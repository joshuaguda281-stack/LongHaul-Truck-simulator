from pathlib import Path
from math import cos, sin, pi
import random
import numpy as np
import trimesh as mesh

output = Path(__file__).resolve().parents[1] / 'native' / 'models'
output.mkdir(exist_ok=True)
pieces = []
random.seed(912)
black, rubber, chrome, glass = '131c26', '252934', 'c0c9ce', '28465b'
paint, gold, ivory, red = 'b52e20', 'ffaf26', 'e2e3df', 'fb3021'


def finish(name):
    model = mesh.util.concatenate(pieces)
    model.export(output / (name + '.glb'))
    pieces.clear()


def put(shape, center, color, angle=0, axis=(1, 0, 0)):
    if angle:
        shape.apply_transform(mesh.transformations.rotation_matrix(angle, axis))
    shape.apply_translation(center)
    shape.visual.vertex_colors = [*bytes.fromhex(color), 255]
    pieces.append(shape)


def box(center, size, color, angle=0, axis=(1, 0, 0), bevel=0):
    if bevel:
        points = []
        for dimension in range(3):
            extents = np.array(size, float) - 2 * bevel
            extents[dimension] = size[dimension]
            points.extend(mesh.creation.box(extents).vertices)
        shape = mesh.convex.convex_hull(np.array(points))
    else:
        shape = mesh.creation.box(size)
    put(shape, center, color, angle, axis)


def rod(start, end, radius, color, sides=10):
    put(mesh.creation.cylinder(radius, segment=[start, end], sections=sides), (0, 0, 0), color)


def wheels(axles, width=1.07, radius=.49, detailed=True):
    for axle in axles:
        for sign in (-1, 1):
            for inset, span, factor, tint in [(0, .35, 1, rubber), (.16, .06, .68, black), (.19, .04, .54, chrome), (.22, .04, .28, '71808c')]:
                center = width + inset
                rod((sign*(center-span/2), radius, axle), (sign*(center+span/2), radius, axle), radius*factor, tint, 20 if detailed else 12)
            if detailed:
                for index in range(8):
                    angle = index*pi/4
                    box((sign*(width+.216), radius+.2*sin(angle), axle+.2*cos(angle)), (.018,.058,.058),black)


box((0,.77,-1.6),(1.87,.48,6.8),black)
box((0,2.34,-3.91),(2.45,3.52,2.37),paint,bevel=.14)
box((0,3.98,-3.75),(2.31,.48,1.89),paint,bevel=.18)
box((0,2.86,-5.07),(2.28,1.05,.16),glass,-.075,bevel=.06)
box((0,3.46,-5.12),(2.45,.18,.36),black,-.15)
box((0,1.53,-5.1),(1.75,1.43,.14),black,bevel=.06)
for row in range(8):
    box((0,.92+row*.157,-5.176),(1.65,.037,.036),chrome if row in (0,6) else '495662')
box((0,.54,-5.04),(2.44,.41,.36),paint,bevel=.07)
box((0,.56,-5.235),(.57,.15,.03),gold)
box((0,1.84,-5.21),(.31,.31,.03),chrome,pi/4,(0,0,1))
for sign in (-1,1):
    box((sign*1.22,2.87,-4.17),(.06,.99,1.49),glass,bevel=.024)
    box((sign*1.23,1.92,-3.95),(.03,.17,1.97),gold)
    box((sign*1.24,2.16,-3.42),(.06,.08,.27),black)
    box((sign*1.02,.96,-5.106),(.35,.32,.17),ivory,bevel=.04)
    box((sign*1.03,1.18,-5.106),(.34,.07,.16),gold)
    box((sign*1.3,3.21,-4.84),(.49,.06,.11),black)
    box((sign*1.49,2.9,-4.84),(.16,.74,.28),black,bevel=.06)
    box((sign*1.02,.84,-1.81),(.43,.75,1.56),chrome,bevel=.15)
    for band in (-2.36,-1.32):
        box((sign*1.02,.84,band),(.45,.77,.08),rubber)
    box((sign*1.09,1.07,.19),(.47,.12,2.41),black)
    for height in (.41,.63):
        box((sign*1.12,height,-4.6),(.32,.08,.55),chrome)
for sign in (-1, 1):
    for index in range(7):
        box((sign*1.237,3.53+index*.05,-3.08),(.025,.022,.44),black)
    for index in range(4):
        box((sign*1.246,1.4,-4.45+index*.32),(.04,.058,.22),chrome)
    rod((sign*1.025,1.15,-2.5),(sign*1.025,3.9,-2.5),.085,chrome,20)
    box((sign*1.026,3.53,-5.221),(.18,.067,.024),gold)
    box((sign*1.496,2.92,-4.695),(.125,.61,.025),'738ea0')
    for height in (2.15,2.29):
        box((sign*.52,height,-5.18),(.92,.021,.026),chrome)
for edition, tone in [('tractor','b52e20'),('atlas','216580'),('summit','d69b34')]:
    variant = mesh.util.concatenate(pieces)
    colors = variant.visual.vertex_colors.copy()
    colors[np.all(colors[:,:3]==list(bytes.fromhex(paint)),axis=1),:3] = list(bytes.fromhex(tone))
    variant.visual.vertex_colors = colors
    variant.export(output / (edition + '.glb'))
pieces.clear()

box((0,.99,5.1),(1.8,.44,12.4),black)
box((0,2.66,5.15),(2.5,2.86,12.75),'204458',bevel=.055)
for sign in (-1,1):
    for rib in range(48):
        box((1.251*sign,2.69,-1.08+rib*.264),(.042,2.68,.067),'306078')
    for height in (1.25,4.05):
        box((sign*1.26,height,5.15),(.06,.1,12.8),chrome)
    box((1.284*sign,2.29,5.15),(.024,.29,12.64),gold)
    for height in (.51,.78):
        box((1.18*sign,height,3.9),(.07,.12,5.9),chrome)
    box((sign*.625,2.66,11.55),(1.19,2.73,.09),'e6e8dd')
    for lock in (.23,1.02):
        rod((sign*lock,1.33,11.63),(sign*lock,4,11.63),.035,'536877')
        box((sign*lock,2.08,11.67),(.31,.07,.06),black)
    for height in (1.52,2.66,3.76):
        box((1.15*sign,height,11.62),(.2,.1,.05),chrome)
    box((sign*.89,1.52,11.68),(.33,.16,.04),gold)
    box((sign*.91,.81,11.44),(.57,.22,.14),red)
    box((sign*.91,.51,11.44),(.63,.09,.14),ivory)
box((0,.4,11.38),(2.52,.17,.18),chrome)
box((0,.74,11.39),(.6,.16,.08),gold)
finish('freight')

wheels([0])
for piece in pieces:
    piece.apply_translation((0,-.49,0))
finish('axle')

wheels([0])
pieces = [piece.apply_translation((-1.07,-.49,0)) for piece in pieces if piece.centroid[0]>0]
for index in range(36):
    angle = index*pi/18
    box((0,.488*cos(angle),.488*sin(angle)),(.345,.011,.021),'171b21',angle)
finish('tyre')

for index in range(3):
    floors = [5,9,14][index]
    height = floors*3.2
    box((0,height/2,0),(14,height,14),['a06547','b6a994','a5b1b8'][index])
    for level in range(floors):
        for sign in (-1,1):
            box((sign*7.02,level*3.2+1.7,0),(.1,1.85,13.65),glass)
            box((0,level*3.2+1.7,sign*7.02),(13.65,1.85,.1),glass)
        box((0,level*3.2+3,0),(14.58,.2,14.58),ivory)
    for sign in (-1,1):
        for shift in range(-6,7,2):
            box((sign*7.13,height/2,shift),(.18,height,.16),chrome)
            box((shift,height/2,sign*7.13),(.16,height,.18),chrome)
    box((2,height+1.5,0),(5,3,6),rubber)
    rod((-4,height,1),(-4,height+5,1),.08,chrome)
    finish('city'+str(index))

for sign in (-1,1):
    box((0,2.9,sign*5),(.35,5.8,.35),ivory)
    box((0,1.05,sign*3),(.82,2.1,1.34),'187969',bevel=.09)
    box((0,1.46,sign*3),(.86,.45,1.01),black)
    box((0,.22,sign*3),(.88,.16,1.4),gold)
    rod((0,2.1,sign*3),(0,5.7,sign*3),.09,chrome)
box((0,5.88,0),(11,.53,16),'197465')
box((0,5.72,0),(11.05,.14,16.05),gold)
box((0,5.54,0),(10.96,.21,15.95),ivory)
finish('station')

for variation, tint in enumerate(['da9555','acb7a4','d6b996']):
    box((0,1.66,0),(11.9,3.32,5.72),tint)
    box((0,3.45,.23),(12.5,.19,7.23),'843b2e' if variation<2 else '486073',.075)
    box((0,2.64,3.6),(12.25,.14,1.87),'4d5353',.09)
    box((0,3.17,2.89),(11.6,.71,.1),['295853','ba4a30','30465b'][variation])
    for offset in (-5.7,-1.9,1.9,5.7):
        box((offset,1.25,4.38),(.11,2.5,.11),chrome)
    for offset in (-3.9,0,3.9):
        box((offset,1.22,2.89),(3.31,2.44,.13),black)
        box((offset,1.2,2.97),(2.89,2.4,.075),'49666a')
        for height in (.46,.94,1.42,1.90):
            box((offset,height,3.02),(3,.029,.03),rubber)
    finish('shops'+str(variation))

for name, tint, van in [('saloon','b9d0d8',False),('taxi','edd483',False),('matatu','eeeee4',True)]:
    box((0,.71,0),(1.87,.74,4.6),tint,bevel=.14)
    box((0,1.28 if not van else 1.52,.1),(1.73,.69 if not van else 1.18,2.76 if not van else 4.2),glass,bevel=.24)
    box((0,1.61 if not van else 2.08,.1),(1.48,.105,2.33 if not van else 3.92),tint,bevel=.05)
    box((0,.64,-2.29),(.88,.3,.05),black)
    for sign in (-1,1):
        box((sign*.64,.81,-2.27),(.39,.15,.085),'fff6c7')
        box((sign*.64,.8,2.27),(.37,.2,.085),red)
        box((sign*.875,1.29,.08),(.035,.65,.09),black)
        if van:
            box((sign*.94,.86,0),(.016,.18,4.33),gold)
            for post in (-1,0,1):
                box((sign*.871,1.56,post),(.05,.9,.08),black)
    box((0,.6,2.31),(.5,.12,.03),gold)
    wheels([-1.43,1.44],.76,.34,False)
    finish(name)

for variant in range(4):
    rod((0,0,0),(.21,3,0),.208,'5a4134',7)
    for branch in range(7):
        angle = branch*2.39
        tip = (cos(angle)*branch*.51,5.25-branch*.26,sin(angle)*branch*.51)
        rod((.18,2.05,0),tip,.09,'5a4134',6)
        crown = mesh.creation.icosphere(subdivisions=1)
        crown.vertices *= np.array([2.4,random.uniform(.74,1.4),2.14])*np.random.uniform(.85,1.17,(len(crown.vertices),1))
        put(crown,tip,random.choice(['495e30','708038','627b35','425f35','7c8937']))
    finish('acacia'+str(variant))

box((0,-.57,-.89),(2.53,.58,.64),'212933',bevel=.065)
box((0,-.298,-.9),(2.55,.062,.7),'39414a',bevel=.027)
box((0,-.4,-.542),(2.44,.032,.02),'af7541')
for sign in (-1,1):
    box((sign*1.2,.11,-1.11),(.137,1.48,.21),rubber,.16)
    box((sign*.915,-.367,-.54),(.42,.12,.08),black)
    for slat in range(4):
        box((sign*.915,-.405+slat*.025,-.497),(.38,.009,.01),chrome)
box((0,.67,-.87),(2.5,.22,.71),'353638',bevel=.08)
for index in range(8):
    box((-.35+index*.1,-.49,-.55),(.07,.055,.05),red if index==4 else black)
for sign in (-1,1):
    box((sign*.62,-.252,-1.06),(.85,.018,.082),black)
    for vent in range(18):
        box((sign*(.23+vent*.045),-.242,-1.06),(.009,.01,.079),'53606a')
    box((sign*1.18,-.38,-.55),(.11,.4,1.08),'2a3038',bevel=.04)
    box((sign*1.11,-.32,-.46),(.05,.035,.43),'ba8852')
    rod((sign*.3,-.22,-1.226),(sign*.96,-.23,-1.226),.009,black)
    rod((sign*.93,-.28,-1.215),(sign*.54,-.22,-1.226),.012,black)
    for dial in range(3):
        center = sign*(.455+dial*.087)
        rod((center,-.352,-.59),(center,-.352,-.512),.035,chrome,24)
        rod((center,-.352,-.512),(center,-.352,-.504),.03,rubber,24)
        box((center,-.33,-.5),(.006,.014,.006),ivory)
finish('dash')
for sign in (-1,1):
    center = sign*.159
    rod((center,0,-.02),(center,0,.003),.059,chrome,40)
    rod((center,0,.003),(center,0,.005),.055,black,40)
    for index in range(31):
        angle = pi*(1.25-index/20)
        box((center+.046*cos(angle),.046*sin(angle),.0055),(.011 if index%5==0 else .005,.0018,.001),ivory if index<26 else red,angle,(0,0,1))
finish('cluster')
put(mesh.creation.torus(major_radius=.224,minor_radius=.019,major_sections=40,minor_sections=10),(0,0,0),'202329')
for angle in (0,pi,pi*1.5):
    box((cos(angle)*.14,sin(angle)*.14,0),(.159,.044,.026),'44484e',angle,(0,0,1))
box((0,0,.008),(.2,.13,.06),'202329',bevel=.022)
box((0,0,.043),(.041,.041,.007),chrome,pi/4,(0,0,1))
finish('helm')
