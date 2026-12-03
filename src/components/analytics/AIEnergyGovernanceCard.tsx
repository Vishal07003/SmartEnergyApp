import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ShieldCheck, Sparkles, TrendingDown, AlertTriangle } from 'lucide-react-native';
import { Colors, IconSizes, IconStroke, Typography, Spacing, BorderRadius } from '../../constants/theme';
import {
  BackendAIAnomaliesResponse,
  BackendAIFinancialSavingsResponse,
  BackendAIRecommendationsResponse,
} from '../../services/api/backendTypes';

interface AIEnergyGovernanceCardProps {
  financial: BackendAIFinancialSavingsResponse | null;
  recommendations: BackendAIRecommendationsResponse | null;
  anomalies: BackendAIAnomaliesResponse | null;
}

export const AIEnergyGovernanceCard: React.FC<AIEnergyGovernanceCardProps> = ({
  financial,
  recommendations,
  anomalies,
}) => {
  const anomalyCount = anomalies?.summary.total_anomalies ?? 0;
  const recItems = recommendations?.recommendations ?? [];

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <ShieldCheck size={IconSizes.card} color={Colors.primary} strokeWidth={IconStroke.regular} />
          <Text style={styles.title}>AI Financial & Energy Insights</Text>
        </View>
        <View style={styles.activePill}>
          <Text style={styles.activePillText}>
            {anomalyCount} {anomalyCount === 1 ? 'Anomaly' : 'Anomalies'}
          </Text>
        </View>
      </View>

      {/* Financial Summary Section */}
      {!financial ? (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>Financial summary unavailable.</Text>
        </View>
      ) : financial.status === 'TARIFF_NOT_CONFIGURED' ? (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeTitle}>Tariff Not Configured</Text>
          <Text style={styles.noticeText}>
            Set your electricity tariff in system settings to view cost and savings.
          </Text>
        </View>
      ) : financial.status === 'NO_DATA' || !financial.estimated_cost ? (
        <View style={styles.noticeBox}>
          <Text style={styles.noticeTitle}>No Cost Data</Text>
          <Text style={styles.noticeText}>
            No usage data for this period.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.indexBanner}>
            <View style={styles.indexInfo}>
              <Text style={styles.indexTitle}>
                Estimated Cost (Tariff: ₹{financial.tariff_inr_per_kwh?.toFixed(2)}/kWh)
              </Text>
              <Text style={styles.indexSubtitle}>
                Daily: ₹{financial.estimated_cost.daily_inr.toFixed(2)} · Weekly: ₹{financial.estimated_cost.weekly_inr.toFixed(2)} · Monthly: ₹{financial.estimated_cost.monthly_inr.toFixed(2)}
              </Text>
              {financial.estimated_cost.estimated_monthly_bill_inr !== null ? (
                <Text style={styles.billText}>
                  Est. Monthly Bill: ₹{financial.estimated_cost.estimated_monthly_bill_inr.toFixed(2)}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.metricsGrid}>
            <View style={styles.metricBox}>
              <View style={styles.metricHeader}>
                <Sparkles size={IconSizes.support} color={Colors.warning} strokeWidth={IconStroke.regular} />
                <Text style={styles.metricLabel}>POTENTIAL SAVINGS</Text>
              </View>
              <Text style={styles.metricVal}>
                ₹{(financial.potential_savings?.estimated_wastage_cost_inr ?? 0).toFixed(2)}
              </Text>
              <Text style={styles.metricSub}>
                {(financial.potential_savings?.wasted_kwh ?? 0).toFixed(2)} kWh measured wastage
              </Text>
            </View>

            <View style={styles.metricBox}>
              <View style={styles.metricHeader}>
                <TrendingDown size={IconSizes.support} color={Colors.primary} strokeWidth={IconStroke.regular} />
                <Text style={styles.metricLabel}>REALIZED SAVINGS</Text>
              </View>
              <Text style={styles.metricVal}>
                ₹{(financial.realized_savings?.realized_savings_inr ?? 0).toFixed(2)}
              </Text>
              <Text style={styles.metricSub}>
                {(financial.realized_savings?.saved_kwh ?? 0).toFixed(2)} kWh verified saved
              </Text>
            </View>
          </View>
        </>
      )}

      {/* Anomalies Snapshot */}
      {anomalies && anomalyCount > 0 ? (
        <View style={styles.anomalyBanner}>
          <AlertTriangle size={IconSizes.support} color={Colors.warning} strokeWidth={IconStroke.regular} />
          <Text style={styles.anomalyText}>
            {anomalies.anomalies[0].title} ({anomalies.anomalies[0].severity})
          </Text>
        </View>
      ) : null}

      {/* AI Recommendations List */}
      <View style={styles.recsSection}>
        <Text style={styles.recsTitle}>RECOMMENDATIONS</Text>
        {!recommendations || recommendations.status === 'INSUFFICIENT_DATA' ? (
          <Text style={styles.emptyRecText}>
            Not enough readings for recommendations yet.
          </Text>
        ) : recItems.length === 0 ? (
          <Text style={styles.emptyRecText}>No recommendations for this period.</Text>
        ) : (
          recItems.slice(0, 5).map(rec => (
            <View key={rec.recommendation_id} style={styles.recItem}>
              <View style={styles.recDot} />
              <View style={styles.recContent}>
                <Text style={styles.recTitle}>
                  [{rec.priority}] {rec.title}
                </Text>
                <Text style={styles.recText}>{rec.suggested_action}</Text>
              </View>
            </View>
          ))
        )}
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
    marginBottom: Spacing.base,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  title: {
    fontSize: Typography.sizes.cardHeading,
    fontWeight: Typography.weights.semibold,
    color: Colors.navyDark,
    marginLeft: 6,
  },
  activePill: {
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
  },
  activePillText: {
    fontSize: Typography.sizes.xxs,
    fontWeight: Typography.weights.bold,
    color: Colors.primaryDark,
  },
  noticeBox: {
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  noticeTitle: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.bold,
    color: Colors.navy,
    marginBottom: 2,
  },
  noticeText: {
    fontSize: Typography.sizes.xxs,
    color: Colors.textMuted,
    lineHeight: 16,
  },
  indexBanner: {
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  indexInfo: {
    flex: 1,
  },
  indexTitle: {
    fontSize: Typography.sizes.sm,
    fontWeight: Typography.weights.bold,
    color: Colors.textMain,
  },
  indexSubtitle: {
    fontSize: Typography.sizes.xxs,
    color: Colors.textMuted,
    marginTop: 4,
    lineHeight: 16,
  },
  billText: {
    fontSize: Typography.sizes.xs,
    fontWeight: Typography.weights.bold,
    color: Colors.primaryDark,
    marginTop: 4,
  },
  metricsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  metricBox: {
    width: '48.5%',
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: BorderRadius.sm,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  metricHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  metricLabel: {
    fontSize: Typography.sizes.xxs,
    fontWeight: Typography.weights.bold,
    color: Colors.textMuted,
    marginLeft: 4,
    letterSpacing: 0.5,
  },
  metricVal: {
    fontSize: Typography.sizes.base,
    fontWeight: Typography.weights.bold,
    color: Colors.textMain,
  },
  metricSub: {
    fontSize: Typography.sizes.xxs,
    color: Colors.textMuted,
    marginTop: 2,
    lineHeight: 14,
  },
  anomalyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: BorderRadius.sm,
    padding: Spacing.sm,
    marginBottom: Spacing.md,
    gap: 6,
  },
  anomalyText: {
    fontSize: Typography.sizes.xxs,
    fontWeight: Typography.weights.semibold,
    color: Colors.navy,
    flex: 1,
  },
  recsSection: {
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
    paddingTop: Spacing.sm,
  },
  recsTitle: {
    fontSize: Typography.sizes.xxs,
    fontWeight: Typography.weights.bold,
    color: Colors.textMuted,
    letterSpacing: 0.5,
    marginBottom: Spacing.xs,
  },
  emptyRecText: {
    fontSize: Typography.sizes.xxs,
    color: Colors.textMuted,
    lineHeight: 16,
  },
  recItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  recDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Colors.primary,
    marginTop: 6,
    marginRight: 6,
  },
  recContent: {
    flex: 1,
  },
  recTitle: {
    fontSize: Typography.sizes.xxs,
    fontWeight: Typography.weights.semibold,
    color: Colors.navy,
  },
  recText: {
    fontSize: Typography.sizes.xxs,
    color: Colors.textMuted,
    lineHeight: 15,
  },
});
