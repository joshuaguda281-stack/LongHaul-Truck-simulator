export const routes = [
  ['sierra','Sierra Nevada, USA','Truckee → Reno','Timber',2414,1250,'I-80','sky',12,4,18],
  ['desert','Monument Valley, USA','Kayenta → Bluff','Steel pipe',3862,2050,'US 163','mesa',7,2,24],
  ['coast','Oregon Coast, USA','Newport → Florence','Lumber',5149,2800,'US 101','ocean',19,3,16],
  ['kenya','Nairobi, Kenya','Nairobi → Voi','Machinery',4800,3200,'A109','savanna',10,3,21],
  ['highlands','Great Rift Valley, Kenya','Nairobi → Nakuru','Tea',5650,3800,'A104','rift',17,7,14],
  ['tsavo','Tsavo, Kenya','Voi → Mombasa','Coffee',4200,2800,'A109','savanna',6,2,16],
  ['highlands','Western Kenya','Nakuru → Eldoret','Grain',6050,4100,'A104','rift',14,6,23],
  ['kenya','Kilimanjaro, Tanzania','Namanga → Arusha','Farm supplies',3750,2500,'T2','savanna',9,5,17],
  ['highlands','Eastern Uganda','Jinja → Kampala','Produce',3400,2300,'A109','rift',13,4,12]
]
export const lengthLabel=(index,meters)=>index>=3?`${(meters/1000).toFixed(2)} km`:`${(meters/1609).toFixed(2)} mi`
