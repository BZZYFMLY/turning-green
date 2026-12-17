// @ts-check
// Whole-word profanity list of every build (Firebase and CrazyGames alike), from CrazyGames' profanity list (docs/crazy-games/requirements/06-multiplayer.md#chat-and-user-generated-content-ugc,
// the linked sheet, 40 926 entries, read on 2026-12-17) that the stems of net/profanity.js do not catch, normalised
// as there (lower case, letter swaps undone, a repeated letter kept once). As the sheet asks, they count only as
// whole words ("pain in the ass" yes, "assassin" no). Left out: phrases (their words are checked one by one), entries
// that are not letters, and the common English and Hungarian words of the list ("home", "body", "test", "ball",
// "also"...; the 10 000 most common English words, the 15 000 / 30 000 most common English / Hungarian subtitle words),
// except the clearly vulgar ones among them ("sex", "horny"...). Not "anal": normalised it is the Hungarian "annál".
export const BAD_WORDS = new Set((
  'abo abortionist abuser acrotomophilia adolph aeoius aeolus aeoluz africon ahoie ahole aligatorbait amcik anai ' +
  'analanie analprobe analproie analsex andskota anhero anilingus anilinguz anus anuz arabush areoia areoie ' +
  'areola areole arian arschloch arse arsebager arsebandit arseblaster arsecowboj arsecowboy arsehat arseho arsehoi ' +
  'arsehoie arsehol arsehore arsehot arsejockej arsejockey arsekis arsekiser arsekisz arselick arselicker arselover ' +
  'arseman arsemonkej arsemonkey arsemunch arsemuncher arsepacker arsepirate arsepupies arsepupiez arseranger arses ' +
  'arsewipe arsez arshoie arshole arsholes arsholez arze asbag asbager asbandit asbang asbangecl asbanged asbanger ' +
  'asbangs asbangz asbanq asbaq asbite asblaster asciown asclovn asclown ascowboj ascowboy ascracker asez asface ' +
  'asgoblin ashat asheacl ashead ashoi ashoie ashoies ashoiz ashol asholz ashoper asjacker asjockej asjockey ' +
  'askiown askis askiser askisz asklovn asklown aslick aslicker aslover asman asmaster asmonkej asmonkey asmunch ' +
  'asmuncher asniger aspacker aspirate aspupies aspupiez asramer asranger asucker aswacl aswad aswhoie aswhole ' +
  'aswipe aswipes aswipez aszhole autoerotic axwouncl axwound azazei azazel azazet azhoie azhole azs azshole ' +
  'babeiand babelancl babeland babez babybater babyjuice backdorman baidy baie balbag balbaq balclj balcly baldj ' +
  'baldy balgag balgaq balgravj balgravy balicker balis balisy baliz balizy balkicking balkickinq balsack balsj ' +
  'balsy balsz balz balzj balzy bampot bangbro bangbros bangbroz banginq banq bareback barelylegai barelylegal ' +
  'barelylegat barenakecl barenaked barf barface barph bastarcl bastarclo bastarcls bastarclz bastercl bastercls ' +
  'basterclz basterd basterds basterdz bastinaclo bastinado basyarcl basyarcls basyarclz basyard basyards basyardz ' +
  'bawclj bawcly bawdj bawdy bazoms bazomz bazongas bazongaz baztard bdsm beanej beaner beaners beanerz beaney ' +
  'beardedciam beardedclam beastalitj beastiai beastiaity beastial beastialitj beastiality beastialty beastiat ' +
  'beastilitj beastility beastlality beatch beatof beatofph beatophf beatophph beatyourmeat beavercleaver ' +
  'beaverlips beaverlipz beaztiality befcurtains befcurtainz beiend belencl belend beliend beotch bestiai bestiaity ' +
  'bestial bestialitj bestiality bestialty bestiat bestlality beyotch beztiality biatch bicurious bicuriouz biew ' +
  'bigas bigasz bigbastarcl bigblack bigbreasts bigbreastz bigbut bigtits bigtitz bimbo bimbos bimboz biotch ' +
  'biowjob birdlock biteme blackman blovjob blowjoie blowyourloacl blowyourload blsht bltch bluegum bluequm ' +
  'bluewafie bluewafle blumpkin blwjb bobeye bobiecl bobied bobies bobiez bobj bobz boches bochez bocl boclj bocly ' +
  'bodij bodilj bodiy bodj bofing bofinq boger bohunk boie boiey boiez boink boiocks boiockz boiolas boiolaz boiox ' +
  'bokake bolick boliok boliox bolok bolox bondage bondaqe bonecl boned boner boners bonerz bonq bosomj bosomy bote ' +
  'botha bothas bothaz botie botj botlip botycai botycail botycait botycal botycali botycalt bountybar bozer bozj ' +
  'bozy brasiere breastjob breastjoie breastlover breastman breastz brecler breder brothei brothel brothet ' +
  'brownshowers brownshowerz bruneteaction bstlty bstrd btch buceta budhaheacl budhahead bufies bufiez bugerecl ' +
  'bugered bugering bugerinq bugerj bugery bugqer bugqr bugr bukake bulcrap buldike buldyke buletvibe buletvie ' +
  'bulidyke bulturcls bulturclz bulturds bulturdz bumbandit bumhoie bumhole bumhote bungabunga bungas bungaz ' +
  'bunghoie bunghole bunq burheacl burhead bustj busty butbang butbanq butchbabes butchbabez butchdike butchdyke ' +
  'butcheks butchekz butface butheacl buthoie buthole butman butmuch butmunch butmuncher butpirate butpiug butplug ' +
  'butpluq butstain butwipe byatch caca cacker cacksucka cacksucker cahnt cahnts cahntz cahone cameljockej ' +
  'cameljockey cameltoe camgiri camgirl camgirt camsiut carpetmuncher cavk cawk cawks cawkz caz cazo cervix chav ' +
  'cherypoper chesticie chesticle chickslick chinaman chinamen chinaswecle chinaswede chinc chincs chincz chinga ' +
  'chingchong chingchonq chink chlnk chnk choacl choad chocle chode chodes chodez christkiler christkilier chufnuts ' +
  'chufnutz cipa circlejerk cit clamdiger clamdiver clamn clansman clansmen clanswoman clanswomen clevelandsteamer ' +
  'clik clit clitface clitj clitoris clitoriz clitorus clitoruz clits clity clitz clogwog clogwoq cloverclamps ' +
  'cloverclampz clunge clunqe clyk clyke cnlngs cnt cnts cntz cnut cnuts cnutz cocain cochie cochj cochy coitai ' +
  'coital coitat coitus coituz cojones cojonez cokmuncher coksucka colies coliez comie comshot conas conasz condog ' +
  'condoq conz coprolagnia coprophilia copulate corksucker cornhoie cornhole cowgiri cowgirt cpfolder crabz ' +
  'crackpipe crapj creampie cretin cripie critest crotchjockej crotchjockey crotchmonkej crotchmonkey crotchrot ' +
  'crote cumbubie cumbuble cumdumpster cumer cumfest cumguzier cumguzler cuming cuminq cumjockej cumjockey cumquat ' +
  'cumquen cumsiut cumstain cumtart cumz cunie cunilingus cunilinguz cunilingvs cunilngus cuningus cunj cunlingus ' +
  'cuny curymuncher cvm cvnilingus cvnt cvnts cvntz cyalis cyaliz cyberfuc cybersex cyberslimer dago dagos dagoz ' +
  'damnation damnecl damnit darkej darkey darkie darkj darky dawgiestyie dawgiestyle dck deapthroat dego ' +
  'dendrophilia depaction depthroat devilworshiper diaperdadclj diaperdadcly diaperdadj diaperdady diclo didie ' +
  'didle dik dike dikheacl dikhead dilclo dilido diligaf diligaph dilwecl dilwed dimwit dingie dingleberies ' +
  'dingleberiez dingleberj dinglebery dink dinks dinkz dipship dipstick dirsa dirtypilovs dirtypilows dirtypilowz ' +
  'dixiedike dixiedyke djk dlck dochbag dochbaq dofus dofuz dogiestyie dogiestyle dogin doging doginq dogstyie ' +
  'dogstyle dogystyie dogystyle dokie dolcet domez dominatricks dominatrickz dominatrics dominatricz dominatrix ' +
  'donkeypunch donkeyriber donq dopej dotheacl dothead doubledong doubledonq doublelift doublelipht douch douchbag ' +
  'douchbaq douchebag douchebags douchebagz douchebaq douchej douchewafie douchewafle douchey dox doxed doxing ' +
  'dragquen dragqwen drinkbleach dryhump duche dumas dumasz dumbas dumbases dumbasez dumj dunecon dvcla dvda ' +
  'dxkheacl dxkhead dyefij dyefiy dyeflj dyefly dyk dyke dykes dykez dziwka earotics earoticz easysiut eatbalis ' +
  'eatbaliz eatbals eatbalz eatme eatmyas eatmyasz eatpusj eatpuszy echeye echi ejackulate ejaculate ejaculatecl ' +
  'ejaculated ejaculates ejaculatez ejaculating ejaculatings ejaculatingz ejaculatinq ejaculation ejakulate enema ' +
  'epsteindidntkilhimself epsteinisland erect erection erotism esohbe ethnics ethnicz excrement exkwev exkwew ' +
  'extacj extacy extasj extasy extazy facist fack fackin facking fackinq fackr faeces faecez fagbag fagbaq fagecl ' +
  'faged faget fagets fagetz faging faginq fagit fagits fagitz fagj fagots fagotz fagq fagqy fagtarcl fagtard fagz ' +
  'faig faigs faigt faigz faing fainq faiq fakinq fancuio fanculo fanj fanjy fanybandit fanyflaps fanyflapz fanyj ' +
  'fap faqz fark fartecl farted fartinq fartj fartknocker farty fatas fatasz fcuk fcukecl fcuked fcuker fcukin ' +
  'fcuking fcukinq fcukr fcuks fcukz feak fecai fecal fecat feces fecez feck fecker feckin fecking feckinq feilatio ' +
  'feking fekinq felate felatio felatlo felch felchecl felched felcher felching felchinq feliatio feltch feltcher ' +
  'feltching feltchinq femalesquirtin femdom femoid fgt fick ficken figing figinq fingerbang fingerbanq fingering ' +
  'fingerinq fistecl fisted fister fisting fistinq fistj fisty fiyd fiydye fkin fking fkinq fkn fkng fknq flamer ' +
  'flanqe flasher flicl flid fliker fljcl fljd flozj flozy flt flucknuts flucknutz flycl flyclye flyd flydie flydje ' +
  'flydye fnck foacl foad foah fobar fohrer foid fokcl fokd fokecl foked foker fokin foking fokinq fondie fondle ' +
  'foreskin forneye forni fornicate fotaction fotjob fotjoie fotlicker fotstar fotze foursome fqn frex friga ' +
  'friginq frigq friq froting frotinq fscks fsckz fuak fuaker fubar fuc fucvit fucwit fudgepacker fudgpacker fugij ' +
  'fugiy fuglj fugly fuhrer fuq furbox furburger futanareye futanari futkret futkretzn fux fuxor fvhrer fxck gaeye ' +
  'gaj gajs gajz gangbang gangbangecl gangbanged gangbanger gangbangs gangbangz gangbanq ganja gash gasthejews ' +
  'gatorbait gayas gayasz gaybob gayboie gayboj gayboy gayclo gaydo gaygiri gaygirl gaygirt gayhoie gayhole gayiord ' +
  'gaylorcl gaylord gaysex gaytarcl gaytard gaywacl gaywad gayz gej genitai genitais genitaiz genital genitals ' +
  'genitalz genitat getiton gey gfj gfy ghaj ghay ghej ghey ghislaine ghislainemaxwel gigoio gigolo gimp ginch ' +
  'ginzo gipo gips gipz girlontop girlsgonewicl girlsgonewid girlsgonewilcl girlsgonewild giveheacl givehead glans ' +
  'glanz glazedonut gnikcuf gnikcuph goatcx goatse goatze godam godamnecl godamnes godamnez godamnit godpop ' +
  'godrinkbleach godsdamn gogiri gogirl gogirt goks gokun gokz goldenshower goliwog goliwoq gonacl gonacls gonaclz ' +
  'gonad gonads gonadz gonorehea gonzagas gonzagaz goregasm goris goriz gotohei gotoheil gotoheit gotohel gotoheli ' +
  'gotohelt goyim gphj gphy greasebai greasebail greasebait greasebal greasebali greasebalt groicl groid gromer ' +
  'grope grostulation gspot gtfo gtpho guba guiclo guizeye guizi gumer guro gwailo gwaio gweilo gweio gyopo gyp ' +
  'gypecl gyped gypie gypj gypo gypos gypoz gypsjs gypsys gypsyz gypy hairyback halfbrecl halfbred halfcaste ' +
  'hancljob handjob handjoie hardcoresex hardon heb hebephile hebs hebz heie heil heit heli helis heliz helt helz ' +
  'hentaeye hentai herp herpez herpj herpy heshe hijackinq hilbilies hilbiliez hilbilij hilbiliy hilbilj hilbily ' +
  'hindo hitier hndjb hoar hoare hobag hobaq hodgie hoe hoer hoes hoez hokah hokerz holestufer holestufpher homej ' +
  'homicicle homo homobangers homobangerz homoej homoerotic homoey honger honkej honkers honkerz honkey honkie ' +
  'honkj honky hor hore horis horiz horndavg horndawg horndawq horndog horndoq hornej horney horniest hornj horny ' +
  'hosejob hosejoie hoser hotcari hotcarl hotcart hotchick hotdamn hoters hoterz hototrot hotpusj hotpuszy hotsex ' +
  'howtoki howtokil howtokili howtokilt howtokit howtomurcler howtomurder huevon hugefat humpecl humped humper ' +
  'humpher humphim humpin humping humpinq husj hustier husy huszy hvns hvnz hymen hymie iaser ibiowu iblovu iblowu ' +
  'iez ikeymo ilegais ilegaiz ilegals ilegalz inbrecl inbred incest incezt injun insest intercourze intheas ' +
  'intheasz inthebuf inthebufph inthebuphf inthebuphph ioser iozer israeis israeiz israelians israelianz israels ' +
  'israelz ities itiez jackas jackasz jackhoie jackhole jackof jackofph jackophf jackophph jacktheriper jageye ' +
  'jagof jagofph jagophf jagophph jailbait jap japcrap japie japz jefreyepstein jelydonut jepstein jeries jeriez ' +
  'jerkas jerkasz jerkecl jerked jerkophf jerkophph jesuschrist jev jewecl jewed jewes jewesz jigabo jigaroneye ' +
  'jigaroni jigerbo jigj jigqy jigs jigz jihacl jihad jijibo jimfish jis jisim jism jisz jiz jizcl jizd jizecl ' +
  'jized jizim jizin jizjuice jizm jizn jizum jlz jublies jubliez jugaio jugalo jugz junglebunies junglebuniez ' +
  'junglebunj junglebuny junkj junky kacap kafer kafir kafirs kafirz kafpher kafphir kafphre kafr kafre kanake ' +
  'kanker kants kantz kaphfir kaphir kaphr katsap kavk kawk kcicl kcid kcuf kcuph khokhoi khokhol khokhot khunt ' +
  'kidyfidier kidyfidler kiger kike kikes kikez kilyourselfirl kinbaku kinkj kinkster kisas kisasz kjs klansman ' +
  'klansmen klanswoman klanswomen klke klotzak kms knobeacl knobead knobecl knobed knobencl knobend knober ' +
  'knobheacl knobhead knobing knobinq knobjockj knobjocky knobjokej knobjokey knobz knockers knockerz knoie knoiez ' +
  'knule knulie koches kochez kock kondum kondums kondumz kotch krap krapj krapy kraut kufar kuksuger kum kumbubie ' +
  'kumbuble kumbulbe kumbulie kumer kuming kuminq kums kumz kunilingus kunilinguz kunja kunt kunts kuntz kurac ' +
  'kurwa kusheye kushi kwailo kwaio kyke kykes kykez kyopo kyrpa kys kysirl kysrn kyz labia lactate lactoicls ' +
  'lactoiclz lactoids lactoidz ladyboj ladyboy lameas lameasz lapdance lardas lardasz lazer lebos leboz lech leitch ' +
  'lesbain lesbajn lesbayn lesbianz lesbin lesbo lesbos lesboz lesbyterian lez lezbe lezbefriencls lezbefrienclz ' +
  'lezbefriends lezbefriendz lezbian lezbians lezbianz lezbo lezbos lezboz lezian lezie lezies leziez lezj lezo ' +
  'lezy libiclo libido lickinq lickme livesex lmao lmfao lncest loadedgun loadedqun loinz lolicon lolita ' +
  'lolitaexpres lovebone lovego lovegun lovejuice lovemaking lovemakinq lovemuscie lovemuscle lovepistoi lovepistol ' +
  'lovepistot lovequn loverocket lowliphe lozer lube lubejob lubejoie lubra luckycameltoe lugan luie lusting ' +
  'lustinq lustj lusty mabuno macaca magicwancl magicwand mahbuno makemecome mamhon mams mamz manhater manpaste ' +
  'maricon masochist masokist mastabate mastabater masterb masterbait masterbaiter masterbat masterbate masterbates ' +
  'masterbatez masterbating masterbatinq masterbation masterbations masterbationz masterblaster masterieb ' +
  'mastrabator mastrbait mastrbate masturbat masturbate masturbating masturbatinq masturbation mastvrbate ' +
  'matresprinces matresprincesz maumau maxeye mazturbate mcfaget meatbeater meatrack meinfuhrer meinkampf menaqe ' +
  'menses mensez menstruate menstruation mger mgor mibun mickeyfin mideast miercla mierda mif milf milph minge ' +
  'minqe miph misionarj mlst mockej mockey mockie mockj mocky mofo mofucer mohterfucer mohterfucers mohterfucerz ' +
  'mohterphuk moiest molezt molie moncricket moneyshot mong mongoloid monkleigh mopho mosheacl moshead mosiem ' +
  'moskai moskal moskat moslem moterfucer mothafucer motherlovebone mouliewop moundofvenus moundofvenuz mstrbt ' +
  'mthafuca mthafucas mthafucaz mthrfcuker mthrfcukr mufdive mufdiver mufdiving mufdivinq mufindiver muflikcer ' +
  'mufph mufphs mufphz mufs mufz muiku mulato mulku muncher munging munginq muphf muphph murcler muscheye muschi ' +
  'mutha muthafecker muthafucer muther mzungu mzunqu nacl nacls naclz nad nads nadz nakecl nambia nambla napaim ' +
  'napj nast nastyho nastysiut nawasheye nawashi nazeye nazism ncst neckecl necked neckurself neckyourself necro ' +
  'negres negrez negro negroes negroez negroicl negroid neona neonazeye nepiophile ngr niba nimphomania nimrocl ' +
  'ninj niny nipie niple niplering niplerinq niples niplez niq niqa niqar niqr niqur nitit nlga nlger nlgor nlple ' +
  'nob nobheacl nobhead nobjockj nobjocky nobjokej nobjokey noie nokej nokey nokie nokj noky nonce noner npl nucle ' +
  'nudger nudie nuditj nudity numbnuts numbnutz nutcaze nutsack nymph nympho nymphomania octopusj octopuszy ' +
  'omorasheye omorashi onanism ontherag ontheraq opiate orafis orafiz oralij oraliy oralj oraly orgasim orgasims ' +
  'orgasimz orgasm orgasmic orgasms orgasmz orgasum orgazm orgies orgiez orgj orgy oriface orifice orifis orifisz ' +
  'orospu orqy ovarj ovary ovum ovums ovumz packeye packi packie packj packy padclj padcly padj paeclo paedo ' +
  'paedofie paedofile paedophie paedophile paedophiles paedophilez pakeye paki pakie pakis pakiz pakj paky ' +
  'palesimian pancakeface panoch pansj pansy panteye panti pantie panties pantiez pantj panty panzy paska pastie ' +
  'pastj pavn pcp pdphl peaclo peado peadofie peadofile peadofiles peadofilez pearlnecklace pecker peckerheacl ' +
  'peckerhead peckerwocl peckerwod peclo peclophile peging peginq pehoie pehole peinus peinuz penas penaz penchocl ' +
  'penchocls penchoclz penchod penchods penchodz penclj pencly pendejo pendj pendy peniai penial peniat penie ' +
  'penile peniz penls penthouze penus penusz penuz pepshov pepshow pepshpv pepshpw perv perversion pervert peyes ' +
  'phag phagot phaleye phali phalic phalieye phanj phany phap phaq pheck phecking pheckinq phelatio phelching ' +
  'phelchinq pheque phequing phequinq phk phkn phn phok phonesex phqn phuak phuc phuk phukecl phuked phuker phuking ' +
  'phukinq phuks phukz phungkj phungky phunqky phuq phux picaninj picaniny pickaninies pickaniniez pickaninj ' +
  'pickaniny piefke piephke pierdoi pierdol pierdot pikej pikey pikj piky pilowbiter pimei pimel pimet pimp pimpecl ' +
  'pimped pimper pimpis pimpiz pimpjuic pimpjuice pimpsimp pinko piscl pisd pisecl pisers piserz pisez pisflaps ' +
  'pisflapz pisheacl pishead pisin pisinq pisof pisofph pisophf pisophph pispig pispiq pisr pisz piszer piszr ' +
  'piumper pizcla pizda playboj playbunj playbuny playgiri playgirl playgirt pleasurechest plicker plumper pms pmz ' +
  'pns pocha pocho pocketpoi pocketpol pocketpot pofph pofs pofter pofters pofterz pofz pohms pohmz poiak polac ' +
  'polack polak polesmoker polock pomiegrant ponaneye ponani ponanj ponany ponce pontang pontanq pontse ponypiay ' +
  'ponyplaj ponyplay popchute poper poperscoper poph pophf pophph pophs pophz popimp popinq popuncher porchmonkej ' +
  'porchmonkey porchmonkies porchmonkiez porwhitetrash postaber potj poundtovn poundtown preten pric prik prikr ' +
  'princealbertpiercing princealbertpiercinq priq pron prostitute prucle psy pthc pube pubes pubez pubic pubiclice ' +
  'pubis pubiz pudboj pudboy puie puker punaneye punani punanj punany punkas punkasz punkj punta puntang puntanq ' +
  'purinapricnes purinapricnesz purinaprinces purinaprincesz puse puseye pusi pusie pusies pusiez pusj pusjs pust ' +
  'pusz pusze puszy puta puto puzsy puzy pvsy qahbeh qfy quashie queaf queaph quef queph querbait querhoie querhole ' +
  'quero quers querz queve quickj quicky quif quifph quim quimsteak quiphf quiphph qver qweir qwer qwers qwerz qyp ' +
  'qypy raciai raciat racj ragheacl ragheacls ragheaclz raghead ragheads ragheadz raping rapinq rapist rapizt ' +
  'raplst raunch rautenberg rautenberq rearencl rearend rearentrj rearentry recktum rectai rectal rectat rectum ' +
  'rectus rectuz redleg redleq redneck reichsfuhrer renob renoie repher retarcl retarcled rgsm riger riming riminq ' +
  'rimjav rimjaw rimjob rimjoie ritarcl ritard rlmjob rmjb roastie ropeurself ropeyourself rpst rtarcl rtard rtrd ' +
  'rumpramer ruskeye ruski ruskie sadism sadist sadom sambos samboz samckdadclj samckdadcly samckdadj samckdady ' +
  'sanche sanclm sandier sandm sanger santorum sapho scag scalywag scalywaq scank scantij scantilj scantily scantiy ' +
  'scaq schafpher scheis scheisz schi schizo schlampe schlong schlonq schmuck schvartse schvartze schwart schwartze ' +
  'scisoring scisorinq screv screwecl screwinq screwyou scroat scrog scroq scrot scrote scrotum scrucl scrud ' +
  'scumbag scumbaq scumber sekz sendmeapicofyou sepo septics septicz sex sexecl sexed sexfarm sexhouncl sexhound ' +
  'sexhouse sexhouze sexing sexinq sexj sexkiten sexo sexpot sexslave sextogo sextoj sextojs sextoy sextoys sextoyz ' +
  'sexuai sexuat sexy sexymoma shag shagbucket shager shagin shaging shaginq shagstres shagstresz shamedame ' +
  'sharmuta sharmute shat shawtypimp shemaie shemale shenej sheney shibareye shibari shinoia shinola shipai shipal ' +
  'shipat shirtlifter shirtlifters shirtlifterz shiz shiznit shjt shl shlt shota shotacon shrimping shrimpinq sht ' +
  'shylock shyt shyte shytj shyty siegheil siopy sisj siszy siut sivt sixsixsix sixtynine sixtyniner skag skanck ' +
  'skaq sket skinflute skrib skribz skriez skum skumbag skumbaq skurwysjn skurwysyn slag slanteje slanteye slantj ' +
  'slanty slantyeje slantyeye slaper slaq slavedriver slea sleaze sleazj slezebag slezebai slezebail slezebait ' +
  'slezebal slezebali slezebalt slezebaq slideitin slimebai slimebail slimebait slimebal slimebali slimebalt ' +
  'slimebucket slopeheacl slopehead slopej slopejs sloper slopey slopeys slopeyz slopez slopj slopyseconds slt sltj ' +
  'slty sltz slvt smackthemonkej smackthemonkey smeg smegma smelij smeliy smelj smeq smut smutj smuty snarf snarph ' +
  'snatchpatch snowback snowbaling snowbalinq snufph snuphf snuphph socksucker sodom sodomi sodomise sodomite ' +
  'sodomize sodomj sodomy soie souse sousecl soused souze spac spaca spaghetibencler spaghetibender spankthemonkej ' +
  'spankthemonkey spastic spaz spaza spc spearchucker sperm spermacicle spermacide spermbag spermbaq spermhearcler ' +
  'spermhearder spermhercler spermherder sphencter spick spicz spierdaiaj spierdalaj spig spigotj spigoty spik ' +
  'spiks spikz spiq spitroast splc splitai splitail splitait sploge sploqe spludge spludqe spoge spoqe spreadeagie ' +
  'spreadeagle spreadlegs spreadlegz spunk spunking spunkinq squareheacl squarehead squav squaw squintj squinty ' +
  'squirting squirtinq staber stagq steamj stfu stifj stifphj stifphy stify stiphfy stonecl stphu strapaclo ' +
  'strapado strapon stripciub stripclub stripcluie stroking strokinq stroliop strolop stuinties stuintiez stupicl ' +
  'styledogj styledogqy styledogy suckas suckasz suckecl suckinq suckme suckmyas suckmyasz suckmytit suckof ' +
  'suckofph suckophf suckophph suckster suckz suicicle sumofabiatch swalower swampguinea swastika swated swinger ' +
  'syphiliz tacoheacl tacohead taintedlove tantra tarbabies tarbabiez tarbabj tarbaby tarbaiey tarcl tawclry tawdrj ' +
  'teabaging teabaginq tercl testez testicai testical testicat testicie testicle testicles testiclez testis testiz ' +
  'tets tetz tez thicklip thicklips thicklipz thicko thirdeje thirdeye thirdleg thirdleq thresome threwaj threway ' +
  'throating throatinq thuq tieclup tiedup tightwhite tigolbities tigolbitiez tigoldbities tigoldbitiez tinkie ' +
  'titbitnipij titbitnipiy titbitniplj titbitniply titeye titi titie titiez titis titiz titj titjob titjoie ' +
  'titlicker titlover titz tlts tnuc togaf togaph tongethruster tongueina tonguethrust tonguethruster tonguetramp ' +
  'toples toplesz tortur toser tosers toserz tospot tosr tosurs tosurz toszer toszr totz towelheacl towelhead ' +
  'trailertrash tranie tranj transexuai transexuat transvestite trashj tribadism tribadist tripiex triplex trny ' +
  'troiz trots trotz tubgiri tubgirl tubgirt tuckahoe tuneloflove turcl turd turnon tush tushj tushy tva tvat tvats ' +
  'tvatz twa twink twt twunt twunter twunts twuntz udgepacker ugij ugiy uglj ukrop undiez undresing undresinq ' +
  'unwecl upskirt uptheas uptheasz upthebut urethra urinai urinat urinate urophilia uteruz uzeye vaglna vajayjaj ' +
  'vajayjay vajina valjina vank vanker vaq venusmouncl venusmound vetback vgn vhore vibrater vibrator vietconq ' +
  'vigra virginbreaker vitu vjayjaj vjayjay vog vorarephilia voyeur vuiva vuliva vulva wacl wad wanq waystecl ' +
  'waysted wazo wecl wedgie weiner weirclo welcher wenie wetback wetdream wetspot whacker whanker whankers whankerz ' +
  'whi whiger whitej whitepower whitetrash whitey whities whitiez whoar whor whoralicious whoraliciouz whoring ' +
  'whorinq whr wichser wiga wiger wilies wiliez wilij wiliy wilj wiseas wiseasz wizer wnk wnkr woclj wocly wodj wog ' +
  'woger woging woginq wogq wogqer wogs wogz womie wop woq wose woze wrinkledstarfish wtbck wtf wtph wusz wuzie ' +
  'xhoie xhole xratecl xrated xrse xrseh xrsehoi xrsehoie xrsehol xrsehole xrsehot xrze yaoeye yaoi yarpie yeastj ' +
  'yeasty yelowman yelowshowers yelowshowerz yicl yiclo yid yidcloi yido yidoi yifj yifphj yifphy yify yiphfy yobo ' +
  'yourtits yourtitz zabourah zhit zigabo ziperhea ziperheacl ziperhead zlut zophie zophile zophilia zpic zub zubie '
).trim().split(' '));
