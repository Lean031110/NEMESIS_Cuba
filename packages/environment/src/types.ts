export type WeatherCondition = 'clear' | 'partly_cloudy' | 'cloudy' | 'rain' | 'storm' | 'heat';

export type WeatherSeason = 'dry' | 'rainy';

export interface WeatherState {
  readonly condition: WeatherCondition;
  readonly season: WeatherSeason;
  readonly temperatureC: number;
  readonly humidity: number;
  readonly windKph: number;
  /** Texto escrito en español criollo; nunca se genera con modelos. */
  readonly summary: string;
  readonly isDaylight: boolean;
  readonly dayKey: string;
  readonly segment: 'dawn' | 'morning' | 'afternoon' | 'evening';
}

export interface WeatherQuery {
  readonly worldId: string;
  readonly nowMs: number;
  readonly timeZone?: string;
}

export type AmbientKind = 'sound' | 'smell' | 'crowd' | 'power' | 'animal' | 'transport';

export interface AmbientEvent {
  readonly id: string;
  readonly kind: AmbientKind;
  readonly label: string;
}

export interface AmbientState {
  readonly placeKind: string;
  readonly crowd: 'empty' | 'quiet' | 'busy';
  readonly noise: 'low' | 'medium' | 'high';
  readonly events: readonly AmbientEvent[];
  readonly weather: WeatherState;
}

export interface AmbientQuery {
  readonly worldId: string;
  readonly placeId: string;
  readonly placeKind: string;
  readonly nowMs: number;
  readonly timeZone?: string;
}
