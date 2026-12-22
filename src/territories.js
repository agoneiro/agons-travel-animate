// Nazwy wg "Urzędowego wykazu nazw państw i terytoriów niesamodzielnych", KSNG, wyd. VIII (2025)
const P = {
  GB: 'Wielkiej Brytanii',
  FR: 'Francji',
  NL: 'Holandii',
  DK: 'Danii',
  NO: 'Norwegii',
  US: 'Stanów Zjednoczonych',
  AU: 'Australii',
  NZ: 'Nowej Zelandii',
};
const T = {};
const add = (p, kind, list) =>
  list.split(';').forEach((s) => {
    const [c, n] = s.split(':');
    T[c] = { n, p, s: kind + ' ' + P[p] };
  });
add(
  'GB',
  'terytorium zamorskie',
  'XA:Akrotiri;XD:Dhekelia;AI:Anguilla;BM:Bermudy;IO:Brytyjskie Terytorium Oceanu Indyjskiego;VG:Brytyjskie Wyspy Dziewicze;FK:Falklandy;GS:Georgia Południowa i Sandwich Południowy;GI:Gibraltar;KY:Kajmany;MS:Montserrat;PN:Pitcairn;TC:Turks i Caicos;SH:Wyspa Świętej Heleny, Wyspa Wniebowstąpienia i Tristan da Cunha',
);
add('GB', 'dependencja Korony brytyjskiej -', 'GG:Guernsey;JE:Jersey;IM:Wyspa Man');
for (const c of ['GG', 'JE', 'IM']) T[c].s = 'dependencja Korony brytyjskiej';
add(
  'FR',
  'departament i region zamorski',
  'GF:Gujana Francuska;GP:Gwadelupa;YT:Majotta;MQ:Martynika;RE:Reunion',
);
add(
  'FR',
  'terytorium zamorskie',
  'BL:Saint-Barthélemy;MF:Saint-Martin;CP:Wyspa Clippertona;TF:Francuskie Terytoria Południowe i Antarktyczne;NC:Nowa Kaledonia',
);
add(
  'FR',
  'wspólnota zamorska',
  'PF:Polinezja Francuska;PM:Saint-Pierre i Miquelon;WF:Wallis i Futuna',
);
add('NL', 'kraj autonomiczny', 'AW:Aruba;CW:Curaçao;SX:Sint Maarten');
add('NL', 'gmina zamorska', 'BQ:Bonaire;XS:Saba;XE:Sint Eustatius');
add('DK', 'terytorium autonomiczne', 'GL:Grenlandia;FO:Wyspy Owcze');
add('NO', 'terytorium zależne', 'XJ:Jan Mayen;SJ:Svalbard;BV:Wyspa Bouveta');
add(
  'US',
  'terytorium nieinkorporowane',
  'GU:Guam;MP:Mariany Północne;PR:Portoryko;AS:Samoa Amerykańskie;VI:Wyspy Dziewicze Stanów Zjednoczonych',
);
add(
  'AU',
  'terytorium zewnętrzne',
  'NF:Norfolk;CX:Wyspa Bożego Narodzenia;HM:Wyspy Heard i McDonalda',
);
add('NZ', 'terytorium zależne', 'TK:Tokelau');
export const TERR = T;
/* Państwo, do którego licznik zalicza dany kod. Terytoria zależne są przypisane do państwa macierzystego, np. Gibraltar (GI) do Wielkiej Brytanii (GB). */
const EXTRA = { UM: 'US', HK: 'CN', MO: 'CN', AX: 'FI', CC: 'AU' };
export const PAR = (cc) => T[cc]?.p || EXTRA[cc] || cc;
export const STATUS = {
  PS: 'status polityczny nierozstrzygnięty',
  EH: 'status polityczny nierozstrzygnięty',
  TW: 'formalnie stanowi część Chin',
};
export const NAMES = {
  CI: 'Wybrzeże Kości Słoniowej',
  CD: 'Demokratyczna Republika Konga',
  CG: 'Kongo',
  MM: 'Mjanma',
  PS: 'Palestyna',
  VA: 'Watykan',
  CV: 'Republika Zielonego Przylądka',
  TL: 'Timor Wschodni',
  NL: 'Holandia',
  AQ: 'Antarktyda',
};
