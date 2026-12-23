import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from '@maplibre/maplibre-gl-style-spec';

import type { Point } from './places';

// RevCrew's own dark map, drawn from OpenFreeMap's free vector tiles (no key, no card).
// Roads and names are brighter than in ready-made dark styles, so they can be read in sunlight.
const LAND = '#12161B';
const TILES = { source: 'tiles' };
const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name']];

const road = (id: string, classes: string[], color: string, width: [number, number, number, number], minzoom: number): LayerSpecification => ({
  id,
  type: 'line',
  ...TILES,
  'source-layer': 'transportation',
  minzoom,
  filter: ['in', ['get', 'class'], ['literal', classes]],
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': color, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], ...width] },
});

const names = (id: string, classes: string[], color: string, size: [number, number, number, number], minzoom: number, maxzoom = 24): LayerSpecification => ({
  id,
  type: 'symbol',
  ...TILES,
  'source-layer': 'place',
  minzoom,
  maxzoom,
  filter: ['in', ['get', 'class'], ['literal', classes]],
  layout: {
    'text-field': NAME,
    'text-font': ['Noto Sans Bold'],
    'text-size': ['interpolate', ['linear'], ['zoom'], ...size],
    'text-max-width': 8,
    'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
  },
  paint: { 'text-color': color, 'text-halo-color': LAND, 'text-halo-width': 1.5 },
});

const BASE: LayerSpecification[] = [
  { id: 'land', type: 'background', paint: { 'background-color': LAND } },
  {
    id: 'green',
    type: 'fill',
    ...TILES,
    'source-layer': 'landcover',
    filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]],
    paint: { 'fill-color': '#17241F', 'fill-opacity': 0.8 },
  },
  { id: 'park', type: 'fill', ...TILES, 'source-layer': 'park', paint: { 'fill-color': '#17241F', 'fill-opacity': 0.6 } },
  { id: 'water', type: 'fill', ...TILES, 'source-layer': 'water', paint: { 'fill-color': '#1B3042' } },
  { id: 'river', type: 'line', ...TILES, 'source-layer': 'waterway', minzoom: 8, paint: { 'line-color': '#1B3042', 'line-width': 1.2 } },
  { id: 'building', type: 'fill', ...TILES, 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': '#1D232B' } },
  road('road-small', ['minor', 'service', 'track'], '#2C343F', [11, 0.5, 18, 12], 11),
  road('road-medium', ['secondary', 'tertiary'], '#3D4856', [8, 0.6, 18, 18], 8),
  road('road-big', ['primary', 'trunk'], '#566476', [5, 0.6, 18, 22], 5),
  road('road-motorway', ['motorway'], '#8A6A55', [4, 0.6, 18, 24], 4),
  {
    id: 'border',
    type: 'line',
    ...TILES,
    'source-layer': 'boundary',
    filter: ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1], ['!=', ['get', 'disputed'], 1]],
    paint: { 'line-color': '#4A5563', 'line-dasharray': [3, 2], 'line-width': 1 },
  },
  {
    id: 'road-name',
    type: 'symbol',
    ...TILES,
    'source-layer': 'transportation_name',
    minzoom: 12,
    layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': ['Noto Sans Regular'], 'text-size': 12 },
    paint: { 'text-color': '#A8B3C2', 'text-halo-color': LAND, 'text-halo-width': 1.5 },
  },
  names('suburb-name', ['suburb', 'neighbourhood', 'quarter'], '#94A3B8', [11, 11, 16, 14], 11),
  names('village-name', ['village', 'hamlet'], '#A8B3C2', [10, 11, 16, 15], 10),
  names('town-name', ['town'], '#CBD5E1', [7, 11, 14, 17], 7),
  names('city-name', ['city'], '#F8FAFC', [4, 11, 12, 21], 4),
  names('state-name', ['state'], '#7C8A9C', [4, 10, 7, 14], 4, 7),
  names('country-name', ['country'], '#94A3B8', [2, 11, 6, 16], 1, 6),
];

/** Every place in riding order; a loop ends with its start again. Without a `line` along the road, a dotted straight one is drawn. */
export type Route = { path: Point[]; line?: Point[] };

/** The map, plus a line and two dots when there is a route to show. */
export function mapStyle(route?: Route): StyleSpecification {
  const style: StyleSpecification = {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { tiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers: BASE,
  };
  if (!route) return style;

  const lngLat = ({ lng, lat }: Point) => [lng, lat];
  const [start, ...others] = route.path;
  const dot = (end: string, point: Point) =>
    ({ type: 'Feature', properties: { end }, geometry: { type: 'Point', coordinates: lngLat(point) } }) as const;
  return {
    ...style,
    sources: {
      ...style.sources,
      route: {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [
            { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: (route.line ?? route.path).map(lngLat) } },
            ...others.map((point) => dot('stop', point)),
            dot('start', start), // last, so it stays on top when a loop ends here
          ],
        },
      },
    },
    layers: [
      ...BASE,
      {
        id: 'route-line',
        type: 'line',
        source: 'route',
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#FF5A1F', 'line-width': route.line ? 4 : 3, ...(!route.line && { 'line-dasharray': [0.1, 2.2] }) },
      },
      {
        id: 'route-dots',
        type: 'circle',
        source: 'route',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 8,
          'circle-color': ['match', ['get', 'end'], 'start', '#F8FAFC', '#FF5A1F'],
          'circle-stroke-color': ['match', ['get', 'end'], 'start', '#FF5A1F', '#F8FAFC'],
          'circle-stroke-width': 3,
        },
      },
    ],
  };
}
