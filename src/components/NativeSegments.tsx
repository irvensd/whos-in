import Segmented from '@expo/ui/community/segmented-control';

export type NativeSegmentsProps = { label: string; values: string[]; index: number; onChange: (index: number) => void };

/** The system segmented control. */
export function NativeSegments({ label, values, index, onChange }: NativeSegmentsProps) {
  return (
    <Segmented accessibilityLabel={label} values={values} selectedIndex={index}
      onChange={(event) => onChange(event.nativeEvent.selectedSegmentIndex)} />
  );
}
