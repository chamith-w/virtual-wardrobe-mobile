import { ScrollView, View } from 'react-native';

import { Button, Skeleton, Text } from '@/components/ui';
import type { DayForecast } from '@/features/weather/types';
import { formatTemp } from '@/features/weather/units';
import { WeatherIcon } from '@/features/weather/WeatherIcon';
import { describeWeather } from '@/features/weather/wmo';
import { formatWeekdayDay, fromDayKey } from '@/lib/dates';
import { usePreferences, type TemperatureUnit } from '@/store/preferences';
import { useTheme } from '@/theme/ThemeProvider';

import type { TripForecast } from './usePacking';

function Day({ day, wet, unit }: { day: DayForecast; wet: boolean; unit: TemperatureUnit }) {
  const { colors } = useTheme();
  const date = fromDayKey(day.date);
  const { summary, icon } = describeWeather(day.code);
  return (
    <View
      accessible
      accessibilityLabel={`${formatWeekdayDay(date)}, ${summary}, high ${formatTemp(day.maxC, unit)}, low ${formatTemp(day.minC, unit)}, ${day.precipitationProbability}% chance of rain`}
      className={[
        'min-w-[62px] flex-1 items-center gap-1.5 rounded-[18px] px-2 py-3',
        wet ? 'bg-accent-secondary-soft' : 'border border-line bg-surface',
      ].join(' ')}
    >
      <Text variant="caption" weight="bold" tone={wet ? 'accentSecondary' : 'ink'}>
        {date.toLocaleDateString(undefined, { weekday: 'short' })}
      </Text>
      <WeatherIcon name={icon} size={22} color={wet ? colors.accentSecondary : colors.ink} />
      <Text variant="display3" style={{ fontSize: 18, lineHeight: 22 }}>
        {formatTemp(day.maxC, unit)}
      </Text>
      <Text variant="caption">{formatTemp(day.minC, unit)}</Text>
    </View>
  );
}

function Note({ text, action }: { text: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View className="items-start gap-3 rounded-md bg-surface-tinted p-4">
      <Text variant="bodySm" tone="muted">
        {text}
      </Text>
      {action ? <Button label={action.label} size="sm" variant="secondary" onPress={action.onPress} /> : null}
    </View>
  );
}

/** The forecast for the trip's own days, or why there isn't one. */
export function ForecastStrip({
  forecast,
  rainyDays,
  tripDays,
  over,
  onRetry,
  onEdit,
}: {
  forecast: TripForecast;
  rainyDays: readonly string[];
  /** How many days the trip lasts. */
  tripDays: number;
  /** The trip has ended: there's nothing left to forecast. */
  over: boolean;
  onRetry: () => void;
  onEdit: () => void;
}) {
  const unit = usePreferences((s) => s.temperatureUnit);
  if (over) return null;
  if (forecast.state === 'loading')
    return (
      <View className="flex-row gap-1.5" accessibilityLabel="Loading the forecast">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} height={116} radius={18} className="flex-1" />
        ))}
      </View>
    );
  if (forecast.state === 'too_far')
    return (
      <Note
        text={`Too far out for a forecast. It opens on ${formatWeekdayDay(fromDayKey(forecast.from))}; until then the suggestions go by the season.`}
      />
    );
  if (forecast.state === 'no_place')
    return (
      <Note
        text="Pick the city from the search to see its forecast here."
        action={{ label: 'Find the city', onPress: onEdit }}
      />
    );
  if (forecast.state === 'failed')
    return <Note text="The forecast didn’t load." action={{ label: 'Try again', onPress: onRetry }} />;
  const missing = tripDays - forecast.days.length;
  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -20 }}
        contentContainerStyle={{ paddingHorizontal: 20, gap: 6, flexGrow: 1 }}
      >
        {forecast.days.map((d) => (
          <Day key={d.date} day={d} wet={rainyDays.includes(d.date)} unit={unit} />
        ))}
      </ScrollView>
      {missing > 0 ? (
        <Text variant="caption" className="mt-2">
          {missing === 1 ? 'The last day isn’t' : `The other ${missing} days aren’t`} in the forecast yet.
        </Text>
      ) : null}
    </View>
  );
}
