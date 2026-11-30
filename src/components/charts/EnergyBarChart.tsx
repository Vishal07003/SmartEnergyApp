import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { Colors, Typography, Spacing, BorderRadius } from '../../constants/theme';
import { HourlyEnergyPoint } from '../../types';

interface EnergyBarChartProps {
  data: HourlyEnergyPoint[];
  peakHourLabel?: string;
  style?: ViewStyle;
}

export const EnergyBarChart: React.FC<EnergyBarChartProps> = ({
  data,
  peakHourLabel,
  style,
}) => {
  // If data is empty or all consumptions are 0, show clean empty state
  const hasData = Array.isArray(data) && data.length > 0 && data.some(d => (d.consumptionKwh ?? 0) > 0);

  if (!hasData) {
    return (
      <View style={[styles.container, style]}>
        <View style={styles.header}>
          <Text style={styles.title}>Hourly Energy Usage</Text>
        </View>
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>No hourly data available</Text>
        </View>
      </View>
    );
  }

  // Calculate actual peak hour if not explicitly provided
  let calculatedPeak = peakHourLabel;
  if (!calculatedPeak) {
    const peakPoint = [...data].sort((a, b) => b.consumptionKwh - a.consumptionKwh)[0];
    if (peakPoint && peakPoint.consumptionKwh > 0) {
      calculatedPeak = `Peak: ${peakPoint.hour}`;
    }
  }

  const maxKwh = Math.max(...data.map(d => d.consumptionKwh), 1);

  return (
    <View style={[styles.container, style]}>
      {/* Header Info */}
      <View style={styles.header}>
        <Text style={styles.title}>Hourly Energy Usage</Text>
        {calculatedPeak ? (
          <View style={styles.peakBadge}>
            <View style={styles.peakDot} />
            <Text style={styles.peakText}>{calculatedPeak}</Text>
          </View>
        ) : null}
      </View>

      {/* Chart Bars Grid */}
      <View style={styles.chartArea}>
        {data.map((item, index) => {
          const heightPercent = Math.max((item.consumptionKwh / maxKwh) * 100, 8);
          const isPeakBar = item.isPeak || (calculatedPeak && calculatedPeak.includes(item.hour));
          return (
            <View key={index} style={styles.barColumn}>
              <View style={styles.barTrack}>
                <View
                  style={[
                    styles.barFill,
                    { height: `${heightPercent}%` },
                    isPeakBar ? styles.peakBar : styles.normalBar,
                  ]}
                />
              </View>
              <Text style={[styles.hourLabel, isPeakBar ? styles.peakHourText : null]}>
                {item.hour.includes(':') ? `${item.hour.split(':')[0]}h` : item.hour}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.card,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  title: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.bold,
    color: Colors.textMain,
  },
  peakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
  },
  peakDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Colors.primary,
    marginRight: 5,
  },
  peakText: {
    fontSize: Typography.sizes.xxs,
    fontWeight: Typography.weights.semibold,
    color: Colors.primaryDark,
  },
  chartArea: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 100,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
  },
  barTrack: {
    width: 12,
    height: 80,
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: 6,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 6,
  },
  normalBar: {
    backgroundColor: Colors.borderDark,
    opacity: 0.35,
  },
  peakBar: {
    backgroundColor: Colors.primary,
  },
  hourLabel: {
    fontSize: Typography.sizes.xxs,
    color: Colors.textMuted,
    marginTop: Spacing.xs,
    fontWeight: Typography.weights.medium,
  },
  peakHourText: {
    color: Colors.primary,
    fontWeight: Typography.weights.bold,
  },
  emptyContainer: {
    height: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: Typography.sizes.xs,
    color: Colors.textMuted,
    fontWeight: Typography.weights.medium,
  },
});
