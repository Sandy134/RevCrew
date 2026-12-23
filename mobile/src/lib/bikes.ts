/**
 * Bikes and scooters sold in India: what is on sale (checked December 2026) plus older models still on the road.
 * Brands are in the order the picker shows them. Riders can type in anything that is missing.
 */
const CATALOGUE: Record<string, string> = {
  'Royal Enfield':
    'Hunter 350, Classic 350, Bullet 350, Meteor 350, Goan Classic 350, Himalayan 450, Guerrilla 450, Himalayan 440, Himalayan 411, Scram 440, Scram 411, Interceptor 650, Continental GT 650, Classic 650, Bullet 650, Bear 650, Shotgun 650, Super Meteor 650, Himalayan 750, Flying Flea C6, Classic 500, Bullet 500, Thunderbird 350, Thunderbird 350X, Thunderbird 500, Thunderbird 500X, Continental GT 535, Electra 350, Machismo 350, Machismo 500',
  Hero:
    'Splendor Plus, Splendor Plus XTEC, Splendor iSmart, Super Splendor, Super Splendor XTEC, HF Deluxe, HF Deluxe Pro, HF 100, HF Dawn, Passion Plus, Passion Pro, Passion XTEC, Glamour, Glamour XTEC, Glamour X 125, Xtreme 125R, Xtreme 160R, Xtreme 160R 4V, Xtreme 200R, Xtreme 200S, Xtreme 250R, Xtreme 150, Xtreme Sports, XPulse 200, XPulse 200T, XPulse 200 4V, XPulse 200T 4V, XPulse 210, Karizma, Karizma R, Karizma ZMR, Karizma XMR, Mavrick 440, Hunk, CBZ, CBZ Xtreme, Achiever, Ignitor, Impulse, Pleasure, Pleasure Plus, Destini 110, Destini 125, Destini Prime, Maestro, Maestro Edge 110, Maestro Edge 125, Duet, Xoom 110, Xoom 125, Xoom 160',
  Honda:
    "Activa, Activa 125, Activa e, QC1, Dio, Dio 125, Grazia, Aviator, Navi, Cliq, ADV 160, Shine, Shine 100, Shine 100 DX, SP 125, SP160, Livo, CD 110 Dream, Dream Yuga, Dream Neo, Unicorn, CB Unicorn 150, CB Unicorn 160, CB Unicorn Dazzler, CB Trigger, CB Twister, Stunner CBF, CB Hornet 160R, CB125 Hornet, Hornet 2.0, X-Blade, CB200X, NX200, CB350, CB350 H'ness, CB350RS, CB350C, CB300F, CB300R, CB500, CB500X, NX500, CB650R, CB750 Hornet, CB1000R, CB1000 Hornet SP, CBR150R, CBR250R, CBR650F, CBR650R, CBR1000RR-R Fireblade SP, Rebel 300, Rebel 500, XR 300L, XR 300 Rally, XL750 Transalp, CRF1000L Africa Twin, CRF1100L Africa Twin, X-ADV, Gold Wing",
  TVS:
    'NTORQ 125, NTORQ 150, Jupiter, Jupiter 125, iQube, Orbiter, X, Scooty Pep Plus, Scooty Zest 110, Scooty Streak, Wego, XL100, Raider, Ronin, Radeon, Sport, StaR City Plus, Victor, Phoenix 125, Fiero, Apache RTR 160, Apache RTR 160 4V, Apache RTR 180, Apache RTR 200 4V, Apache RTR 310, Apache RR 310, Apache RTX 300',
  Bajaj:
    'Pulsar 125, Pulsar 135 LS, Pulsar 150, Pulsar 180, Pulsar 180F, Pulsar 200, Pulsar 220F, Pulsar P150, Pulsar N125, Pulsar N150, Pulsar N160, Pulsar N160 S, Pulsar N250, Pulsar F250, Pulsar NS125, Pulsar NS160, Pulsar NS200, Pulsar NS400Z, Pulsar AS150, Pulsar AS200, Pulsar RS200, Dominar 250, Dominar 400, Avenger 160 Street, Avenger 180 Street, Avenger 220 Street, Avenger Cruise 220, Platina 100, Platina 110, CT 100, CT 110, CT 110X, CT 125X, Freedom 125, Discover 100, Discover 110, Discover 125, Discover 135, Discover 150, V12, V15, XCD 125, Boxer, Caliber, Eliminator, Chetak, Chetak C2501',
  Yamaha:
    'R15 V1, R15 V2, R15 V3, R15 V4, R15M, R15S, YZF-R2, YZF-R3, YZF-R1, MT-15, MT-15 V2, MT-03, MT-09, XSR 155, FZ, FZ-S, FZ-FI V3, FZ-S FI V3, FZS-FI V4, FZ-S Fi Hybrid, FZ-RAVE, FZ 25, FZS 25, FZ X, FZ X Hybrid, Fazer, Fazer 25, Aerox 155, Aerox-E, EC-06, Fascino, Fascino 125 Fi Hybrid, RayZR, RayZR 125 Fi Hybrid, Alpha, RX 100, RX 135, RXZ, RD 350, Enticer, Libero, Gladiator, SZ-RR, Saluto, YBR 110, YBR 125',
  KTM:
    '125 Duke, 160 Duke, 200 Duke, 250 Duke, 390 Duke, 390 Duke R, 790 Duke, 890 Duke R, 1390 Super Duke R, RC 125, RC 160, RC 200, RC 390, 250 Adventure, 390 Adventure, 390 Adventure S, 390 Adventure X, 390 Adventure R, 390 Enduro R, 390 SMC R, 890 Adventure R, 1290 Super Adventure S',
  Suzuki:
    'Access 125, e Access, Avenis, Burgman Street, Lets, Swish, Gixxer, Gixxer SF, Gixxer 250, Gixxer SF 250, V-Strom SX, Intruder 150, Hayate, Slingshot, GS150R, Inazuma, Samurai, Shogun, Shaolin, V-Strom 650XT, V-Strom 800 DE, V-Strom 1000, GSX-8R, GSX-S750, GSX-R1000R, Katana, Hayabusa',
  Triumph:
    'Speed 400, Speed T4, Scrambler 400 X, Scrambler 400 XC, Thruxton 400, Tracker 400, Trident 660, Trident 800, Daytona 660, Daytona 675, Tiger Sport 660, Tiger 800, Tiger 850 Sport, Tiger 900, Tiger 1200, Street Triple 675, Street Triple 765, Street Triple 798 RS, Speed Triple 1050, Speed Triple 1200, Street Twin, Speed Twin 900, Speed Twin 1200, Scrambler 900, Scrambler 1200 X, Bonneville T100, Bonneville T120, Bonneville Bobber, Bonneville Speedmaster, Thruxton R, Rocket 3',
  Jawa: '42, 42 FJ, 42 Bobber, 350, Classic, Perak, 250',
  Yezdi: 'Roadster, Scrambler, Adventure, Roadking, Classic',
  Kawasaki:
    'Ninja 250R, Ninja 300, Ninja 400, Ninja 500, Ninja 650, Ninja 1000, Ninja 1100SX, Ninja ZX-4R, Ninja ZX-6R, Ninja ZX-10R, Ninja ZX-14R, Ninja H2, Ninja H2 SX, Z250, Z300, Z650, Z650RS, Z800, Z900, Z900RS, Z1000, Z1100, Z H2, Versys X 300, Versys 650, Versys 1000, Versys 1100, KLE500, KLX230, KLX230R S, KLX 110R L, KLX 140R F, KLX 450R, KX 112, KX 250, KX 450, W175, W800, Eliminator, Vulcan S',
  BMW:
    'G 310 R, G 310 GS, G 310 RR, F 450 GS, F 750 GS, F 850 GS, F 850 GS Adventure, F 900 GS, F 900 GS Adventure, F 900 R, F 900 XR, R 1200 GS, R 1250 GS, R 1250 GS Adventure, R 1300 GS, R 1300 GS Adventure, R 1250 RT, R nineT, R 12, R 12 nineT, R 12 G/S, R 18, S 1000 R, S 1000 RR, S 1000 XR, M 1000 R, M 1000 RR, K 1600 GTL, K 1600 Bagger, C 400 GT, CE 02, CE 04',
  'Harley-Davidson':
    'X440, X440 T, Street 750, Street Rod, Iron 883, Forty-Eight, SuperLow, Nightster, Sportster S, Pan America 1250, Fat Bob, Fat Boy, Street Bob, Breakout, Heritage Classic, Softail Standard, Low Rider S, Road King, Street Glide, Road Glide, Electra Glide, CVO Street Glide, CVO Road Glide',
  Ducati:
    'Scrambler 800, Scrambler 1100, Monster, Monster 797, Monster 821, Monster 1200, Panigale 959, Panigale V2, Panigale V4, Streetfighter V2, Streetfighter V4, Multistrada 950, Multistrada 1260, Multistrada V2, Multistrada V4, DesertX, Hypermotard 698 Mono, Hypermotard 950, Hypermotard V2, SuperSport 950, Diavel 1260, Diavel V4, XDiavel, XDiavel V4, Formula 73, Desmo450 MX',
  Aprilia:
    'RS 457, Tuono 457, RS 660, Tuono 660, Tuareg 660, RSV4, Tuono V4, SR 125, SR 150, SR 160, SR 125 hp.e, SR 175 hp.e, SR Storm, SXR 125, SXR 160, SXR GT 125, SXR GT 175',
  Vespa: 'ZX 125, VXL 125, VXL 150, SXL 125, SXL 150, Vespa 125, Vespa S 125, Vespa Tech 125, Vespa Qala, LX 125, Notte 125, Urban Club 125, Elegante 150',
  Husqvarna: 'Svartpilen 250, Svartpilen 401, Vitpilen 250, Vitpilen 401',
  Ather: 'Rizta, 450, 450S, 450X, 450 Plus, 450 Apex, Konarc',
  'Ola Electric': 'S1, S1 X, S1 X Plus, S1 Z, S1 Air, S1 Pro, S1 Pro Plus, S1 Pro Sport, Roadster X, Roadster X+',
  Vida: 'V1 Plus, V1 Pro, V2 Lite, V2 Plus, V2 Pro, VX2 Go, VX2 Plus',
  Ultraviolette: 'F77, F77 Mach 2, F77 SuperStreet, F99, X-47 Crossover, Tesseract',
  Revolt: 'RV300, RV400, RV400 BRZ, RV1, RV1+, RV BlazeX',
  Oben: 'Rorr, Rorr EZ',
  Matter: 'Aera',
  Mahindra: 'Mojo 300, Centuro, Pantero, Gusto, Gusto 125, Duro, Rodeo, Flyte',
  BSA: 'Gold Star 650, Bantam 350, Scrambler 650',
  Benelli:
    'Imperiale 400, Leoncino 250, Leoncino 500, TRK 251, TRK 502, TRK 502X, 302R, 302S, 502C, TNT 25, TNT 300, TNT 600i, TNT 600 GT, TNT 899, TNT R',
  Keeway: 'SR 125, SR 250, K-Light 250V, V302C, K300 N, K300 R, Vieste 300, Sixties 300i, RR 300',
  QJMotor: 'SRC 250, SRC 500, SRK 400, SRV 300',
  Zontes: '350R, 350X, 350T, 350T ADV, GK350',
  'CF Moto': '300NK, 650NK, 650MT, 650GT',
  Hyosung: 'GT250R, GT650R, GT650N, GV250 Aquila, ST7, Aquila Pro 650',
  'Moto Morini': 'X-Cape 650, X-Cape 650X, Seiemmezzo Retro Street, Seiemmezzo Scrambler',
  'Moto Guzzi': 'V7, V9 Bobber, V9 Roamer, V85 TT, Audace, Eldorado, California, MGX-21, V100 Mandello',
  'Indian Motorcycle':
    'Scout, Scout Bobber, Scout Sixty, Chief, Chief Bobber Dark Horse, Super Chief, Chief Vintage, Chief Dark Horse, Chieftain, Springfield, Roadmaster, FTR 1200, Challenger, Pursuit',
  'MV Agusta': 'Brutale 800, Brutale 1090, F3 800, F4, Dragster 800 RR, Turismo Veloce 800',
  Italjet: 'Dragster 200',
  LML: 'Freedom, NV, Select, Star Euro, Graptor, Adreno',
  Kinetic: 'DX, Luna, Nova, Flyte, Blaze, Zing',
  Rajdoot: '175, Excel T, GTS 175',
  Ampere: 'Magnus, Magnus EX, Magnus Neo, Primus, Nexus, Reo, Zeal',
  Okinawa: 'Praise Pro, iPraise+, Ridge+, Okhi-90, Dual, Lite',
  'Hero Electric': 'Optima, Photon, NYX, Flash, Atria, Eddy',
  River: 'Indie',
  'Simple Energy': 'One, OneS, Dot One',
  'Bounce Infinity': 'E1, E1+, E1X',
  'Pure EV': 'EPluto 7G, ETrance Neo, eTryst 350, ecoDryft, ETrance+',
  Tork: 'Kratos, Kratos R',
};

export type Bike = { brand: string; model: string };

export const BRANDS = Object.entries(CATALOGUE).map(([name, models]) => ({ name, models: models.split(', ') }));

/** What goes into the profile, for example "Royal Enfield Himalayan 450". */
export const bikeName = ({ brand, model }: Bike) => (model.startsWith(brand) ? model : `${brand} ${model}`);

/** The brand inside a saved bike name, if it is one we know. */
export const brandOf = (bike: string): (typeof BRANDS)[number] | undefined =>
  BRANDS.filter(({ name }) => bike === name || bike.startsWith(`${name} `)).sort((a, b) => b.name.length - a.name.length)[0]; // "Hero Electric" before "Hero"

const SHORT_NAMES: Record<string, string> = { 'Royal Enfield': 're', 'Harley-Davidson': 'hd', 'Ola Electric': 'ola' };

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9+]/g, '');

const INDEX = BRANDS.flatMap(({ name, models }) =>
  models.map((model) => ({ brand: name, model, squashed: squash(model), brandSquashed: squash(name) })),
);

/** Finds bikes by any mix of brand and model, ignoring spaces and dashes: "rx100", "re him", "ns 200". */
export function searchBikes(query: string, brand?: string): Bike[] {
  const words = query.split(/\s+/).map(squash).filter(Boolean);
  if (words.length === 0) return [];
  const whole = words.join('');
  return INDEX.filter(
    (bike) =>
      (!brand || bike.brand === brand) &&
      (words.every((word) => word === SHORT_NAMES[bike.brand] || bike.squashed.includes(word) || bike.brandSquashed.includes(word)) ||
        (bike.brandSquashed + bike.squashed).includes(whole)),
  )
    .map((bike) => ({ bike, rank: bike.squashed.startsWith(whole) ? 0 : bike.squashed.includes(whole) ? 1 : 2 }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ bike }) => ({ brand: bike.brand, model: bike.model }));
}
