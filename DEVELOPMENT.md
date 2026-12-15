# Long Haul 3.0 — Fleet edition

Open `native/project.godot` in Godot 4.4.1 stable and press F5. The project uses the Compatibility renderer. There is no browser runtime. The repository's earlier Web prototype is independent and is not needed for native builds.

## Modules

- `main.gd` manages contracts, save data, manual input, the 2D interface, the satellite map and LAN RPCs. Its camera modes select actual 3D viewpoints in `drive.tscn`.
- `corridor.gd` samples the existing OSRM trace by cumulative distance, projects it relative to the start-to-end chord and limits bend rates. The playable distance is intentionally shorter than the real road. GPS maps progression to the original trace, not the rendered truck's literal coordinates.
- `highway.gd` builds 200 m road and terrain sections, retaining four sections around the driver. Trees, ground cover and marker posts use MultiMesh batches. Junctions, settlements and destination markings are authored procedurally. The 3D vehicle and tree models are not sprites.
- `dynamics.gd` computes axle weights, ratio and clutch response, torque, fuel use, gear selection, yaw, trailer articulation and cab motion. Longitudinal forces are kN and mass is in tonnes. `contacts.gd` integrates 12 independent spring and damper states against an analytical road/shoulder surface. Normal loads and wet grip cap drive and brake forces. The surface approximates small-scale road roughness; it is not a tire mesh collision solver and does not simulate deformable rubber or a complete rigid body.
- `traffic.gd` adjusts approach speeds to queues, vehicles, the island and two timed signals per trip. Side traffic runs on a schedule. Proximity penalties are not rigid-body impacts. Kenyan corridors have a through path around a circular island and a separate drivable fork with a market road. This is not a multi-exit roundabout simulation. Traffic stays on the main road. The map is a geographic reference and does not show the invented fork.
- `company.gd` migrates the original balance into a local career file with a backup. Diesel and condition persist per truck. Hired drivers are assigned to spare trucks, with accounting triggered by the player's delivery, not an offline earnings timer. Real-time vehicle performance depends on the active model and wear.
- `convoy_server.gd` and `convoy_client.gd` provide the optional self-hosted WebSocket protocol. Server-side simulation runs at physics tick rate. Clients send controls, not player transforms, damage totals or payouts. The host stores separate per-endpoint driver progress; online vehicles are standard issue. See `packages/Server.txt` for setup and trust boundaries.
- `drive.gd` assembles the scene, moving instruments, mirror viewport, day/night lighting, headlights, rain, road sound and remote player truck transforms. Mobile reduces vegetation, shadow work, anti-aliasing, mirror refresh and 3D resolution. Profile on actual target hardware before making frame rate claims.

## Models

Import any of `native/models/*.glb` into Blender with File > Import > glTF 2.0. Units are meters, Y is up in the Godot scene, and forward is -Z. The cab and trailer share the kingpin origin. Axles are separate and positioned at runtime. The palette uses vertex colors. These meshes are shipped with the source; Python is only needed to regenerate them. In a Python environment with `numpy`, `scipy` and `trimesh` installed, run `python tools/models.py` from the project root. Back up hand-edited models first: this command overwrites the GLBs.

## Build and verify

Install matching Godot release templates. Import the project once before using the commands below. The presets use the Windows and Linux x86-64 templates and the Android ARM templates. Configure an Android SDK and Java 17 in the editor for Android. The included Android preset exports unsigned; align and sign with your own private key. An APK signed with a different certificate cannot update an installed copy signed by someone else.

```sh
godot --headless --path native --import
godot --headless --path native --fixed-fps 60 -- --smoke
godot --headless --path native --export-release Linux
godot --headless --path native --export-release Windows
godot --headless --path native --export-release Android
```

Run `godot --headless --path native -- --convoy-test --host` and immediately launch another process without `--host` to test LAN. Start a dedicated server with `godot --headless --path native -- --dedicated`. Use separate user data directories for test profiles. Do not put the contents of user:// in distributed source archives.

## Next milestones

Profile High and Eco on each hardware target using Pause > Benchmark. Remaining production work includes surveyed cities and free routing, wheel contact against terrain meshes, network interpolation, a common AI and traffic clock, authenticated portable accounts and managed server deployment. No hardware-specific frame rate is guaranteed by the software renderer checks.
