import { useCallback } from 'react';
import { Text } from 'react-native';
import { SafetyGate, SafetyLoading, useSafetyData } from '../../src/components/SafetyControls';
import { Card, Hint, textStyles } from '../../src/components/ui';
import { useApp } from '../../src/context';
import { reportReasons, reportStatuses } from '../../src/people';

export default function ReportsRoute() {
  return <SafetyGate reports><Reports /></SafetyGate>;
}

function Reports() {
  const { store } = useApp();
  const load = useCallback(() => store.playerReports(), [store]);
  const { data, error, retry } = useSafetyData(load);
  if (!data) return <SafetyLoading retry={retry} error={error} />;
  if (!data.length) return <Card><Hint>You haven’t submitted any reports.</Hint></Card>;

  return data.map((report) => (
    <Card key={report.id}>
      <Text style={textStyles.cardTitle}>{reportReasons[report.reason]}</Text>
      {report.playerName ? <Hint>{report.playerName}</Hint> : null}
      <Hint>{reportStatuses[report.status] + ' · ' + new Date(report.createdAt).toLocaleDateString()}</Hint>
    </Card>
  ));
}
