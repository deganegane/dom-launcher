# Dom — Apple TV launcher za LG webOS

Zamjenski home screen u stilu Apple TV-a za rootane LG TV-e (testirano za LG C5, webOS 11).

- Veliki "Top Shelf" s pozadinom aplikacije u fokusu
- Mreža ikona s povećanjem, sjajem i paralaksom (radi i s Magic Remote pokazivačem)
- **Stremio "Nastavi gledati"**: red kartica s napretkom, pozadine i logotipi serija
- Dugi pritisak na OK → premještanje aplikacija
- Postavke: Stremio prijava, skrivanje aplikacija, otvaranje originalnog LG Home-a

## Instalacija

Preduvjeti: rootan TV, Homebrew Channel, uključen SSH (Homebrew Channel → Settings → SSH).

Na TV-u, preko SSH-a kao root:

```sh
curl -fsSL "https://raw.githubusercontent.com/deganegane/dom-launcher/main/scripts/install.sh?$(date +%s)" | sh
```

Skripta skida zadnji `.ipk` iz GitHub Releases, instalira ga i dodaje autostart
(`/var/lib/webosbrew/init.d/90-dom-launcher`) da se launcher pali nakon paljenja TV-a.

## Home tipka

Instalacija pokreće mali servis (`/home/root/dom-homeguard.sh`) koji prati aplikaciju u prvom planu:
kad god se pojavi LG Home (Home tipka, paljenje TV-a, izlaz iz aplikacije), odmah otvara Dom.
Log: `cat /tmp/dom-homeguard.log`.

Da se pri povratku iz aplikacije ne vidi LG-ovo sučelje, `/home/root/dom-blank-home.sh on` prekrije
raspored LG Homea praznim (bind mount, pokreće ga `init.d/06-dom-blank-home`), a Dom se pojavi uz
kratko pretapanje iz crnog. "Otvori originalni LG Home" u Postavkama privremeno vraća LG Home;
trajno: obriši `06-dom-blank-home` i ponovno pokreni TV. Originalni LG Home i dalje se otvara iz Postavki u launcheru.

LG Input Hook nije potreban (na webOS-u 11 ne zaustavlja Home tipku).

## Izgled

Postavke → "Izgled početnog zaslona" mijenja između:
- **Klasično**: mreža aplikacija, gore "Nastavi gledati".
- **Bočni izbornik**: aplikacije u popisu lijevo; strelica desno ulazi u mrežu kartica.
- **Bento**: velika pločica za ono što gledaš, dvije sporedne, aplikacije u redu ispod (strelica gore).
- **Karusel**: fokusirana aplikacija velika u sredini, susjedne okrenute u 3D; strelica dolje za kartice.
- **Ambijent**: slika preko cijelog ekrana, veliki sat i okrugle ikone; strelica gore za kartice.
- **Traka**, **Konzola**, **Harmonika**: kartice na dnu, ikone u traci ili kao široke ploče.
- **Police**: sve što gledaš, iz svih aplikacija, u jednom redu (s ikonom aplikacije na kartici), ispod mali red aplikacija.
- **Retro TV**: popis kanala starog televizora sa zelenim brojevima, linijama slike i zaobljenim ekranom.
- **Teletekst**: stranica 100 kao na teletekstu, bez slika, s brojevima 101, 102… i crvenom i zelenom trakom.
- **Minimal**: puno prostora, jedan red ikona; strelica gore zamijeni ikone karticama "Nastavi gledati".
- **Kartice**: velika zaobljena istaknuta kartica, ispod nje "Nastavi gledati" i mali red aplikacija.
- **Dubina**: veliki sat koji stoji iza planina, drveća i zgrada na slici (kao zaključani zaslon na iPhoneu), iznad njega
  datum i vrijeme, ispod "Nastavi gledati" na staklenim karticama i aplikacije na staklenoj traci. Kod nacrtanih krajolika
  sat ide točno iza tla; kod fotografija (Bing, Spotlight, Chromecast, Earth View, slike aplikacija) Dom sam traži gdje završava nebo i pomakne sat
  tako da ga prednji plan prekrije otprilike trećinom. Ako na slici nema jasnog neba, sat je ispred slike. Dok kiša pada po
  staklu sat je ispred stakla. Sat je pisan fontom Antonio (SIL Open Font License, `app/fonts/`).
- **Orbita**: aplikacije na luku kotača koji se okreće; fokusirana gore u sredini.
- **Widgeti**: nadzorna ploča: sat, prognoza za 5 dana, današnje vrijeme pred ekranom, "Nastavi gledati" i sve aplikacije (strelica lijevo prelazi na kartice).
- **Kino**: plakati ispod natpisa "KINO DOM" sa žaruljicama; ulaskom u plakate spuste se crne trake kao na platnu.
- **Novine**: zaglavlje, aplikacije kao rubrike, veliki naslov uz crno-bijelu fotografiju i članci ispod.

**Tipke 1–9** na daljinskom u svakom izgledu odmah pokreću prvih devet aplikacija, kao kanale. Zelena tipka otvara Postavke.

Postavke → Tema još ima:
- **Boja iz pozadine**: okvir fokusa, trake napretka i označeni redovi poprime boju slike (krajolika ili aplikacije u fokusu).
- **Plohe**: standardne, **OLED crne** (Postavke i prozori potpuno crni s tankim rubom) ili **staklo** (prozirne i zamućene).
- **Pozadina se polako pomiče**: slika se jedva primjetno približava i odmiče (minuta i pol u jednom smjeru).
- **Snijeg u prosincu**: od 1. prosinca do Sveta tri kralja preko slike pada snijeg, i u čuvaru zaslona; s uključenom opcijom "Kiša i snijeg po ikonama" polako se skuplja na ikonama.

Izbor se pamti.

## Isključivanje Doma

Postavke → "Dom kao početni zaslon" (ili `/home/root/dom-ctl.sh off` / `on`): Home tipka se vraća
na LG Home, a Dom ostaje instaliran kao obična aplikacija iz koje ga možeš ponovno uključiti.

## Pozadine

Dok gledaš neku aplikaciju, servis svakih ~20 s spremi kadar ekrana (`/home/root/dom-shots/`),
a launcher ga koristi kao pozadinu te aplikacije — "ono što si zadnje gledao". DRM sadržaj
(Netflix i sl.) snima se kao crno pa se preskače.

Aplikacije koje imaju svoju pozadinu (npr. Netflix) inače koriste nju. Ostale dobiju ambijentalnu
pozadinu u boji svoje ikone (PS5, Xbox i Switch u boji svog brenda).

Vlastita slika: stavi je u `/home/root/dom-backgrounds/` nazvanu po ID-u ili nazivu aplikacije,
npr. `PS5 Game Console.jpg` ili `youtube.leanback.v4.png` (jpg, png ili webp, idealno 1920×1080).
Učitava se kad se launcher ponovno otvori.

## Stremio

Postavke (zupčanik na kraju mreže) → upiši Stremio email i lozinku. Launcher sprema samo
`authKey`, a "Nastavi gledati" čita s `api.strem.io` (isti API koji koriste službene aplikacije).
Ako zahtjev iz aplikacije ne prođe, launcher ga ponovi preko Homebrew Channel root servisa (`curl`).

Vlastita ikona: stavi sliku u `/home/root/dom-icons/` nazvanu po ID-u ili nazivu aplikacije
(npr. `PS5 Game Console.png`). Konzole na HDMI-ju (PS5, Xbox, Switch) inače dobiju pločicu u
boji brenda s crtežom kontrolera i pozadinu u istoj boji, bez snimke ekrana.

## Stremio epizoda s kartice

Stremio na webOS-u ne prima deep linkove, pa ih Dom zaobilazi: zatvori Stremio, ponovno ga
otvori i preko TV-ovog SSAP sučelja "pritisne" tipke do odabrane kartice (`/home/root/dom-keys.js`).
Pri instalaciji TV jednom traži dozvolu — prihvati je.

Redoslijed tipki je u `/home/root/dom-stremio-keys.txt` (ako ne postoji: `10000 {RIGHT} ENTER 1200 ENTER`; prvi broj je najdulje čekanje — skripta prati ekran i krene čim se Stremio učita; ostali brojevi su pauze u ms):
prvi broj je čekanje u ms, `{RIGHT}` se ponavlja onoliko puta koliko je kartica udaljena od prve.
Log: `cat /tmp/dom-keys.log`.

## Razvoj

Otvori `app/index.html` u pregledniku — bez webOS-a radi u demo modu s lažnim podacima
(strelice, Enter, Escape).

Svaki push na `main` gradi `.ipk` (GitHub Actions) i objavljuje ga kao novi release.

## Blokada firmware ažuriranja

Instalacija dodaje `/var/lib/webosbrew/init.d/05-dom-block-update`, koji pri svakom paljenju:
prekrije `/usr/sbin/update` praznom datotekom, preusmjeri LG update servere (snu/su/su-ssl/
snu-dev/su-dev/nsu.lge.com) na localhost i blokira IP 156.147.69.32 (ako postoji iptables).
Sve su to bind mountovi / pravila u radu — sustav se ne mijenja trajno. Ostaje i nakon uklanjanja
Doma; za poništavanje obriši tu datoteku i ponovno pokreni TV.
Uz to: uključi "Block system updates" u Homebrew Channelu i isključi automatska ažuriranja u postavkama.

## Uklanjanje

```sh
curl -fsSL https://raw.githubusercontent.com/deganegane/dom-launcher/main/scripts/uninstall.sh | sh
```

## Čišćenje i ubrzanje (dom-tune)

`scripts/dom-tune.sh` gasi LG-ove servise za praćenje i reklame, blokira njihove domene u hosts datoteci i smanjuje sistemsko logiranje. Sve je privremeno (runtime): prekidači su u Postavkama Doma, a restart TV-a bez hooka `07-dom-tune` vraća izvorno stanje.

```sh
/home/root/dom-tune.sh status        # izvještaj
/home/root/dom-tune.sh set voice 1   # grupe: track logs voice iot cast tv
/home/root/dom-tune.sh off           # vrati sve odmah
```

Ako se TV dvaput zaredom restarta unutar 10 minuta od primjene, čišćenje se samo pauzira (sigurnosni način).

## Pozadine s interneta

Postavke → Pozadina → "Pozadine s interneta". Kad je uključeno, u pozadini se izmjenjuju fotografije (Bing fotografija dana, Windows Spotlight, Chromecast fotografije, ilustracije krajolika s wallhaven.cc, crtani krajolici koje Dom sam generira (landscapes.js) ili satelitske snimke Google Earth View) umjesto snimki iz aplikacija. Windows Spotlight su fotografije sa zaključanog zaslona Windowsa: Dom ih svakih 12 sati traži nekoliko novih i skuplja ih (do 240). Chromecast fotografije su 702 pejzaža iz Chromecastovog načina mirovanja; popis ide uz aplikaciju (chromecast.js, s javnog popisa github.com/dconnolly/chromecast-backgrounds). Slike kojih više nema na serveru Dom zapamti i preskače (samo kad se neka druga slika odmah zatim učita, pa bez interneta ništa ne briše). Interval se bira (1 min – 1 h), "Zadrži trenutnu pozadinu" pauzira izmjenu, a "Sljedeća pozadina" preskače. Na daljinskima s medijskim ili obojenim tipkama: Play/Pause ili žuta zadržava, Fast-forward ili plava preskače.

## Izgledi

Klasično, Bočni izbornik, Bento, Karusel, Ambijent, Traka, Konzola, Harmonika. Mijenjaju se u Postavke → Izgled početnog zaslona.

## Vremenska prognoza

Postavke → Vremenska prognoza → upiši grad. Ispod sata se prikazuje trenutna temperatura, stanje i dnevni raspon. Podaci: Open-Meteo (bez ključa, besplatno za osobnu upotrebu), osvježava se svakih pola sata dok je Dom na ekranu.

## Čuvar zaslona, brze radnje, PIN

- **Čuvar zaslona** (Postavke → Izgled): nakon 2, 5 ili 10 minuta mirovanja ostaju samo pozadina, sat i prognoza; sat se svake minute pomakne, a nakon 20 minuta slika se dodatno zatamni. Dok je uključen, LG-ev čuvar zaslona se preko Doma ne pali.
- **Brze radnje** (vrh Postavki): gašenje ekrana uz zvuk i tajmer za spavanje (15/30/60/90 min).
- **Otvorene aplikacije** (dugo držanje tipke Natrag, crvena tipka na daljinskom, dugi OK na pločici Postavke ili Postavke → Brze radnje; kod dugog Natrag sustav prvo zatvori Dom pa ga home guard odmah vrati s otvorenim popisom): popis aplikacija koje rade u pozadini; OK zatvara jednu, "Zatvori sve" sve odjednom.
- **Redoslijed aplikacija** (Tema): ručno, najčešće korištene naprijed, ili **po dobu dana** (ujutro naprijed ono što otvaraš ujutro, navečer ono što otvaraš navečer).
- **Način slike i zvuk** (brzi izbornik): Filmmaker, Kino, Standardno, Igre…; zvuk na TV zvučnike, soundbar (ARC), Bluetooth ili slušalice. Način slike vrijedi za aplikacije (HDMI ulazi imaju svoj).
- **PIN za Postavke**: četiri znamenke; bez njega se Postavke (i skrivene aplikacije) ne otvaraju. Zaboravljen PIN: preko SSH-a `/home/root/dom-ctl.sh pinreset`.

## OLED zaštita i noćni način (Tema)

- **Zaštita OLED ekrana** (uključena): cijela slika se svake 3 minute pomakne za nekoliko piksela, a nakon 4 minute bez daljinskog Dom se zatamni. Bilo koja tipka vraća sve.
- **Noćni način**: od 22 do 6 h ili od zalaska do izlaska sunca pozadina je tamnija i toplija.
- **Tajmer kad nešto pokreneš kasno**: između 22 i 4 h pokretanje aplikacije sam uključi tajmer za spavanje od 90 min.

## Živi krajolik

Pozadine → Izvor slika → **Živi krajolik**: krajolik (jezero, dolina, obala) crta se na samom TV-u i prati
pravo doba dana (noć, svitanje, dan, zalazak, sumrak, prema izlasku i zalasku sunca za tvoj grad), a uz postavljenu
prognozu i vrijeme (oblačno, kiša, magla, snijeg, grmljavina). Kad se doba dana ili vrijeme promijeni, slika se odmah zamijeni.
Čuvar zaslona koristi iste krajolike.

## Vremenski efekti

Pozadine → **Vrijeme preko pozadine** (isključeni, statični ili animirani): preko svake pozadine (Bing, ilustracije, Zemlja, snimke aplikacija, krajolici) ide trenutno vrijeme u postavljenom gradu:
- **kiša** i **rosulja**: dva sloja kiše nagnuta vjetrom, u statičnom načinu i kapi na staklu,
- **oluja**: teški tamni oblaci; povremeno bljesne oblak iznutra (daleka munja), rjeđe udari razgranata munja koja izlazi iz oblaka i na trenutak osvijetli krajolik, s dva do četiri treptaja kao prava munja,
- **snijeg**: pahulje su nepravilne nakupine kristala (bliže ponekad s vidljivim krakovima), malo razmazane padom; u daljini sitne, ispred objektiva velike i mutne; njišu se dok padaju,
- **magla**: gušća što je prizor dalje (horizont nestaje, blizina ostaje), prizemna magla u dolini, slojevi se polako valjaju, svjetla sjaje kroz nju,
- **oblačno** i **djelomično oblačno**: oblaci sa svjetlijim vrhovima i tamnijim podnožjem dolaze s vrha slike i polako plove, svjetlo postane ravno, a preko tla putuju sjene oblaka,
- **sunčano** (danju): topli sjaj i zrake iz gornjeg kuta.

I sama slika se mijenja kao što bi je kamera vidjela: po kiši i oluji tamnija i bljeđa, po magli mutnija, po snijegu hladnija, po suncu toplija. Kiša ima tri sloja dubine (mutne kapi blizu objektiva), izmaglicu pri dnu i kapi na staklu s lomom svjetla; oluja razgranate munje, svaki put na drugom mjestu; snijeg mutne pahulje ispred objektiva; magla i oblaci su fraktalni šum; sunce ima zrake i odbljeske objektiva.

Teksture se iscrtaju jednom na TV-u, animacija samo pomiče gotove slojeve. U laganom načinu efekti su statični i slika se ne mijenja.

**Kiša na staklu** (rosulja, kiša, pljusak i oluja, u izgledima gdje slika ide preko cijelog ekrana): slika je iza mokrog,
zamagljenog stakla. Kapi su male leće koje pokazuju oštar dio prizora; poneka kap oteža i sklizne niz staklo, pokupi kapi
na putu, ostavi kapljice i bistriji trag koji se polako ponovno zamagli. Crta se WebGL-om (`app/rainglass.js`) u pola
rezolucije; slike s interneta koje preglednik ne da čitati prvo se spreme na TV. U izgledima s pločama (Bento, Kartice…)
i kad iza nema slike ostaje obična kiša. **Isprobaj efekt** pokaže svaki redom na 30 sekundi. **Efekt** (Prema prognozi, ili kiša, rosulja, oluja, snijeg, magla, oblačno, sunčano) drži odabrani efekt stalno uključen, bez obzira na prognozu i bez postavljenog grada.

**Kiša i snijeg po ikonama** (Pozadine, uključeno kad su efekti animirani; ne u laganom načinu): ispred sučelja padaju
kapi i pahulje (`app/fallfx.js`). Otprilike polovica onoga što pređe vrh ikone, kartice ili widgeta pada na nju, ostalo
prolazi ispred, pa i ikone ispod kartica dobiju svoje. Kap se na vrhu rasprsne u nekoliko kapljica. Pahulje se polako
skupljaju u kapu snijega (za desetak minuta je puna; po snježnoj prognozi brže) koja prati oblik ikone, na zaobljenim
rubovima i okruglim ikonama ne ostaje, i malo je neravna kao da ju je nanio vjetar. Kad se red ikona pomakne, dio snijega
otpadne; kad nestane kartica, snijeg s nje padne; kiša ga ispere, a bez snijega se otopi za minutu. Snijeg u prosincu
pada na isti način. Dok se koristi daljinski, ono što pada stoji, a snijeg na ikonama ih prati.
Slojevi su dva 2D canvasa: snijeg na ikonama crta se samo kad se promijeni ili kad se ikone pomaknu, a ono što pada
25 (snijeg) do 30 (kiša) puta u sekundi. Gdje su ikone čita se nekoliko puta u sekundi, s provjerom da ih ništa ne
pokriva (Postavke, skočni prozori).

## Konzole, obavijesti, pametni dom

- **Kad se upali konzola** (Aplikacije): dok je Dom na ekranu i upali se PlayStation, Xbox ili Switch na HDMI-ju, Dom pita (OK prebacuje) ili odmah prebaci. Ono što se gleda nikad ne prekida. Pokusno: ako ne reagira, pošalji `/tmp/dom-inputs.log`.
- **Obavijest o novoj epizodi** (Računi i prognoza → Stremio): pomoćnik svakih pola sata pita Stremio i pokaže obavijest na TV-u, i dok gledaš drugu aplikaciju.
- **Pametni dom**: Home Assistant adresa, token i scena (ili skripta, automatizacija) kad pokreneš nešto za gledanje i kad se vratiš u Dom (npr. prigušena svjetla pa normalna).

## Dječji profil

Postavke → **Dječji profil**: odaberi aplikacije za dijete i po želji dnevno ograničenje (30 min do 3 h).
Uključuje se iz brzog izbornika (crvena tipka) ili Postavki, a **isključuje samo PIN-om** (zato prvo treba postaviti PIN).
Dok je uključen vide se samo odabrane aplikacije, bez "Nastavi gledati". Kad dnevno vrijeme istekne, home guard vrati Dom preko
bilo čega što se gleda i nove aplikacije se ne pokreću do sutra (ili dok roditelj ne doda 30 min).

## Statistika gledanja

Postavke → **Statistika gledanja**: koliko je danas i zadnjih 7 dana koja aplikacija (i HDMI ulaz) bila na ekranu.
Home guard bilježi samo promjene (`/home/root/dom-usage.log`), ništa ne napušta TV.

## Brzina i memorija

- **Povratak u Dom** je brži: ikone i vlastite slike kopiraju se samo kad se popis aplikacija ili mape `dom-backgrounds`/`dom-icons` promijene (i svakih pola sata); inače se gledaju samo nove snimke ekrana.
- **Lakše slike**: pozadine s interneta najviše 2560 px i 3 MB, velike pozadine kartica učitavaju se unaprijed samo za prve tri.
- **Lagani način** (Tema): bez zamućivanja, sjaja i naginjanja ikona, pomicanja pozadine i snijega.
- **Oslobodi memoriju** (brzi izbornik): zatvori sve aplikacije u pozadini, isprazni predmemoriju sustava i javi koliko je MB slobodno.
- **Zatvaraj zaboravljene aplikacije** (Čišćenje i ubrzanje): nakon 30 min, 1 h ili 3 h bez da je bila na ekranu aplikaciju zatvori pomoćnik. Dom, Stremio i ono što gledaš ostaju.
- **Ugasi Always Ready** (Čišćenje i ubrzanje, isključeno dok ga ne uključiš): ime postavke razlikuje se po firmwareu pa ga skripta traži; ako ga TV nema, u zapisniku (`/tmp/dom-tune.log`) piše "no such setting". Quick Start+ ostaje.
- **Manje sistemskih zapisa** sada i ograničava sistemski dnevnik u RAM-u na 8 MB (do restarta, kao i ostalo).

## Nadogradnja i sigurnosna kopija

- **Nadogradi Dom** (Postavke → Sustav) skida i instalira najnoviju verziju bez SSH-a.
- **Automatski povratak**: instalacija čuva zadnja dva paketa (`/home/root/dom-backup`). Ako se nova verzija ne javi u 45 s nakon pokretanja, odmah se vraća prethodna (Dom to javi pri sljedećem pokretanju). Ručno: Sustav → Stanje sustava → **Vrati prethodnu verziju**, ili `/home/root/dom-install.sh rollback`.
- **Stanje sustava** (Sustav): radi li home guard, pomoćnik, autostart, prazni LG Home, blokada ažuriranja, uparivanje; slobodna memorija i mjesto; zadnje iz zapisnika; ponovno pokretanje servisa.
- **Spremi sigurnosnu kopiju** sprema postavke, ikone, pozadine i uparivanje u `/home/root/dom-backup`; **Vrati** ih učitava natrag.
- **Ugasi Telnet** (Čišćenje i ubrzanje): radi samo ako je SSH uključen i pokrenut.

## Postavke

Prva razina: brze radnje na vrhu, ispod grupe Tema, Pozadine, Aplikacije, Računi i prognoza, Pametni dom, Dječji profil, Statistika gledanja, Čišćenje i ubrzanje i Sustav (sa Stanjem sustava i Naprednim). OK otvara grupu, Natrag vraća razinu više.

Brzi izbornik (dugo Natrag ili crvena tipka) ima gašenje ekrana, tajmer za spavanje, način slike, zvuk, dječji profil i popis otvorenih aplikacija, i ne traži PIN (osim za izlaz iz dječjeg profila).

## Razvoj

`node tests/smoke.js` (treba Playwright s Chromiumom) otvara launcher u pregledniku (demo način, bez TV-a), prolazi sve izglede i sve stranice Postavki i provjerava generator krajolika. GitHub Actions ga pokreće prije svakog builda i na pull requestovima; build ne kreće ako test padne, a nijedan korak ne može visjeti dulje od 15 minuta.
