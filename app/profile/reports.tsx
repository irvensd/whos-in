import { useCallback } from 'react';
import { SafetyGate, SafetyLoading, useSafetyData } from '../../src/components/SafetyControls';
import { EmptyState, List, ListItem } from '../../src/components/ui';
import { useApp } from '../../src/context';
import { formatDate } from '../../src/logic';
import { reportReasons, reportStatuses } from '../../src/people';

export default function ReportsRoute() {
  return <SafetyGate reports><Reports /></SafetyGate>;
}

function Reports() {
  const { store } = useApp();
  const load = useCallback(() => store.playerReports(), [store]);
  const { data, error, retry } = useSafetyData(load);
  if (!data) return <SafetyLoading retry={retry} error={error} />;
  if (!data.length) return <EmptyState icon="flag-outline" title="No reports yet" message="Reports you submit will appear here with their status." />;

  return (
    <List>
      {data.map((report) => (
        <ListItem key={report.id} title={reportReasons[report.reason]} subtitle={report.playerName ?? undefined}
          meta={`${reportStatuses[report.status]}, ${formatDate(report.createdAt)}`} />
      ))}
    </List>
  );
}
