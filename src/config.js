import planeIcon from 'lucide-static/icons/plane.svg?raw';
import carIcon from 'lucide-static/icons/car.svg?raw';
import busIcon from 'lucide-static/icons/bus.svg?raw';
import bikeIcon from 'lucide-static/icons/bike.svg?raw';
import train_frontIcon from 'lucide-static/icons/train-front.svg?raw';
import caravanIcon from 'lucide-static/icons/caravan.svg?raw';
import footprintsIcon from 'lucide-static/icons/footprints.svg?raw';
import shipIcon from 'lucide-static/icons/ship.svg?raw';
import 'maplibre-gl/dist/maplibre-gl.css';
import DARK from './darkstyle.js';

export /* Pojazdy, style map, style animacji i domyślne ustawienia projektu */
const VEHICLES = {
  airliner: {
    n: 'Samolot',
    icon: planeIcon,
    k: 'plane',
    s: 58,
    c: '#f8fafc',
  },
  car: {
    n: 'Samochód',
    icon: carIcon,
    k: 'box',
    s: 30,
    w: 15,
    c: '#ef4444',
  },
  bus: {
    n: 'Autobus',
    icon: busIcon,
    k: 'box',
    s: 54,
    w: 17,
    c: '#f59e0b',
  },
  moto: {
    n: 'Motocykl',
    icon: bikeIcon,
    k: 'bike',
    s: 26,
    w: 6,
    c: '#fb7185',
  },
  train: {
    n: 'Pociąg',
    icon: train_frontIcon,
    k: 'box',
    s: 24,
    w: 12,
    n2: 4,
    g: 3,
    c: '#a78bfa',
  },
  camper: {
    n: 'Kamper',
    icon: caravanIcon,
    k: 'box',
    s: 42,
    w: 18,
    c: '#34d399',
  },
  walk: {
    n: 'Pieszo',
    icon: footprintsIcon,
    k: 'walk',
    s: 16,
    c: '#f1f5f9',
  },
  ferry: {
    n: 'Prom',
    icon: shipIcon,
    k: 'ferry',
    s: 70,
    w: 22,
    c: '#cbd5e1',
  },
};
export const esriTiles = (n) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/${n}/MapServer/tile/{z}/{y}/{x}`;
export const ESRI_CREDIT = 'Tiles © Esri';
export const MAP_STYLES = {
  dark: ['Ciemna', '', '© OpenStreetMap © OpenFreeMap', 19],
  light: ['Jasna', esriTiles('World_Street_Map'), ESRI_CREDIT, 19],
  std: [
    'Standardowa',
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    '© OpenStreetMap contributors',
    19,
  ],
  min: ['Minimalistyczna', esriTiles('Canvas/World_Light_Gray_Base'), ESRI_CREDIT, 16],
  topo: [
    'Topograficzna',
    'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    '© OpenStreetMap © OpenTopoMap',
    17,
  ],
  sat: ['Satelitarna', esriTiles('World_Imagery'), 'Imagery © Esri', 19],
};
export const ANIM_STYLES = {
  cinema: [
    'Cinematic Travel',
    {
      f: 1,
      z: 0.4,
      pitch: 30,
    },
  ],
  min: [
    'Minimal',
    {
      f: 0,
      z: 0,
      pitch: 0,
    },
  ],
  doc: [
    'Documentary',
    {
      f: 1,
      z: -0.5,
      pitch: 25,
    },
  ],
};
export const styleOf = (id, big) =>
  id === 'dark'
    ? DARK
    : {
        version: 8,
        sources: {
          r: {
            type: 'raster',
            tiles: [MAP_STYLES[id][1]],
            tileSize: big ? 512 : 256,
            maxzoom: MAP_STYLES[id][3] - (big ? 1 : 0),
          },
        },
        layers: [
          {
            id: 'r',
            type: 'raster',
            source: 'r',
          },
        ],
      };
export const state = {
  name: 'Wejherowo - Gdańsk',
  stops: [
    {
      n: 'Wejherowo',
      lat: 54.6061,
      lon: 18.2358,
      cc: 'PL',
    },
    {
      n: 'Gdańsk',
      lat: 54.352,
      lon: 18.6466,
      cc: 'PL',
    },
  ],
  veh: 'train',
  mode: 'geo',
  map: 'dark',
  anim: 'cinema',
  color: '#ffb454',
  hl: '#86efac',
  hlOn: true,
  colorAir: '#7dd3fc',
  pitch: 30,
  perf: 'bal',
  pin: 2,
  pout: 4,
  qual: 'hi',
  spd: 1,
  zb: 0,
  res: 1080,
  fps: 30,
  vol: 0.8,
  fi: 1,
  fo: 2,
  sfxOn: true,
  sfxVol: 0.6,
};
