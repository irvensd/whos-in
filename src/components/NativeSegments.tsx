import Segmented from '@expo/ui/community/segmented-control';

export type NativeSegmentsProps = { label: string; values: string[]; index: number; disabled?: boolean; onChange: (index: number) => void };

/** The system segmented control. */
export function NativeSegments({ label, values, index, disabled, onChange }: NativeSegmentsProps) {
  return (
    <Segmented accessibilityLabel={label} values={values} selectedIndex={index} enabled={!disabled}
      onChange={(event) => onChange(event.nativeEvent.selectedSegmentIndex)} />
  );
}
