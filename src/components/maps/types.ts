import type { LatLng } from '@/lib/geo';

export interface MapMarker {
  id: string;
  position: LatLng;
  kind: 'property' | 'agent' | 'agent-live' | 'candidate' | 'approx';
  title?: string;
  draggable?: boolean;
  onDragEnd?: (p: LatLng) => void;
  onClick?: () => void;
}

export type MapViewProps = {
  markers: MapMarker[];
  polyline?: LatLng[] | null;
  center?: LatLng | null;
  zoom?: number;
  className?: string;
  onMapClick?: (p: LatLng) => void;
  fit?: boolean;
  circleKm?: number;
};

export const MARKER_COLORS: Record<MapMarker['kind'], string> = {
  property: '#f57c0b',
  agent: '#1259f0',
  'agent-live': '#15a34a',
  candidate: '#64748b',
  approx: '#f57c0b',
};
