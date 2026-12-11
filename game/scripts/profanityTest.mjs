// The two-language profanity filter (src/net/profanity.js) without the network: `npm run profanitytest`.
// Vulgar forms must be caught; a long list of ordinary Hungarian and English words (industry, energy, nature, music,
// school, places, names) must be left alone. A word wrongly caught goes into ALLOWED (or its stem into WHOLE).
import { isProfane, starProfanity, starHandle } from '../src/net/profanity.js';

let failed = 0;
const check = (ok, label, extra = '') => { console.log(`${ok ? '  ok ' : 'FAIL '} ${label}${ok || !extra ? '' : `: ${extra}`}`); if (!ok) failed++; };

const VULGAR = [
  // Hungarian
  'kurva', 'kúúrva', 'kurvaanyád', 'geci', 'gecis', 'fasz', 'faszfej', 'faszkalap', 'faszom', 'pina', 'pinák', 'picsa',
  'picsába', 'punci', 'buzi', 'buzik', 'szar', 'szarság', 'SZAAAR', 'szaros', 'baszd', 'kibaszott', 'bazdmeg',
  'bazmeg', 'köcsög', 'csicska', 'ribanc', 'lotyó', 'ringyó', 'szopd', 'szopik', 'leszopni', 'húgyos', 'seggfej',
  'seggbe', 'fos', 'fosos', 'pöcs',
  // English
  'fuck', 'Fuuuck', 'Fvck', 'Phuck', 'motherfucker', 'shit', 'bullshit', 'cunt', 'dick', 'cock', 'pussy', 'bitch', 'whore',
  'slut', 'bastard', 'asshole', 'wanker', 'twat', 'prick', 'retard', 'rape', 'nazi', 'neonazi', 'hitler', 'porn',
  'dildo', 'tits', 'cum', 'piss', 'pissed', 'fag',
  // disguised
  'k u r v a', 'f.u.c.k', 'sh!t', '$zar',
];

const ORDINARY = [
  // Hungarian: industry, energy, economy
  'gyár', 'üzem', 'erőmű', 'szénerőmű', 'faszén', 'faszerkezet', 'faszállítás', 'faszállítmány', 'faszobor', 'faszobrász',
  'faszék', 'faszekrény', 'fafeldolgozó', 'fűrésztelep', 'acélmű', 'kohó', 'bánya', 'szénbánya', 'olajfinomító',
  'vegyipar', 'cementgyár', 'szélerőmű', 'napelem', 'vízerőmű', 'atomerőmű', 'akkumulátor', 'transzformátor',
  'kompresszor', 'szivattyú', 'szállítás', 'szállítmány', 'raktár', 'raktározás', 'kikötő', 'vasút', 'vasútállomás',
  'buszállomás', 'autópálya', 'részarány', 'részvény', 'piac', 'kereslet', 'kínálat', 'bevétel', 'kiadás', 'haszon',
  'hasznos', 'hasznosít', 'befektetés', 'hitel', 'adósság', 'gázár', 'gázárak', 'áramár', 'pénzszállító', 'számla',
  'számszaki', 'kiszállítás', 'szárítóüzem', 'szárítás', 'szárító', 'kőszén', 'fosszilis', 'fosszília', 'foszfát',
  'kibocsátás', 'szennyezés', 'szén-dioxid', 'üvegház', 'hulladék', 'komposzt', 'újrahasznosítás', 'szűrő',
  // nature, farming
  'szarvas', 'szarvasmarha', 'szarka', 'szaru', 'szaruhártya', 'szárny', 'száraz', 'szárazság', 'kiszárad', 'szárad',
  'erdő', 'faiskola', 'bükk', 'tölgy', 'fenyő', 'spenót', 'spinát', 'paradicsom', 'búza', 'kukorica', 'repce',
  'szőlő', 'fagy', 'fagyi', 'fagyos', 'tó', 'folyó', 'Tisza', 'Tiszarét', 'Tiszafüred', 'Balaton', 'Duna',
  // music, school, culture
  'basszus', 'basszusgitár', 'basszista', 'szoprán', 'fagott', 'zongora', 'gimnázium', 'gimnazista', 'iskola',
  'egyetem', 'pinakotéka', 'császár', 'huszár', 'kaszárnya', 'bazár', 'baszk', 'Szarajevó', 'szardínia', 'Mészáros',
  // everyday
  'szoba', 'szóba', 'szoptatás', 'szopogat', 'egység', 'segéd', 'segít', 'kopasz', 'kapus', 'buzgó', 'buzog', 'pedáns',
  'pedagógus', 'piñata', 'opinál', 'eszkimó', 'ázsia', 'analízis', 'titkos', 'tűzfal', 'klassz', 'Hasszán', 'spiccel',
  'Spanyol', 'kompost', 'zöld völgy', 'játék', 'mentés', 'barát', 'csapat',
  // English: industry, energy, economy
  'factory', 'plant', 'power station', 'coal', 'refinery', 'pipeline', 'cocktail', 'cockpit', 'stopcock', 'Wankel engine',
  'Babcock', 'retardant', 'flame retardant', 'scrape', 'skyscraper', 'rapeseed', 'rapeseed oil', 'grape', 'drape',
  'parapet', 'trapeze', 'therapist', 'therapy', 'torpedo', 'pedometer', 'pedology', 'encyclopedia', 'speedometer',
  'shiitake', 'Scunthorpe', 'Penistone', 'analyst', 'assessment', 'assembly', 'class', 'passage', 'bass', 'title',
  'titanium', 'cumulus', 'document', 'circumstance', 'Dickens', 'Dickinson', 'Hancock', 'Hitchcock', 'peacock',
  'cockroach', 'cockatoo', 'cockney', 'woodcock', 'shuttlecock', 'prickle', 'prickly', 'knight', 'night', 'midnight',
  'Nigel', 'Nigeria', 'snigger', 'swank', 'Ignazio', 'spice', 'spicy', 'Sussex', 'Essex', 'Cumbria', 'scrapbook',
  'grapefruit', 'mass', 'pass', 'glass', 'grass', 'harass', 'embassy', 'compass', 'shell', 'Shelby', 'Hello',
];

const missed = VULGAR.filter((w) => !isProfane(w) || starProfanity(w) === w);
check(!missed.length, `vulgar forms are caught (${VULGAR.length})`, missed.join(', '));
const caught = ORDINARY.filter((w) => isProfane(w) || starProfanity(w) !== w);
check(!caught.length, `ordinary words are left alone (${ORDINARY.length})`, caught.join(', '));
check(starProfanity('ez egy k u r v a jó játék') === 'ez egy * * * * * jó játék', 'letters written apart are starred together');
check(starHandle('Kurva#1234') === '*****#1234' && starHandle('Anna#0042') === 'Anna#0042', 'a name#tag is starred in its name, the tag stays');
check(starHandle('Anna') === 'Anna' && starHandle('') === '', 'a name without a tag, and an empty one');

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
