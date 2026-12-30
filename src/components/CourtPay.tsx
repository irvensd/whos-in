import { Button, Stack } from './ui';

export function CourtPayLinks({ venmo, cashapp, onOpen }: { venmo: string; cashapp: string; onOpen: (url: string) => void }) {
  if (!venmo && !cashapp) return null;
  return (
    <Stack gap={8}>
      {venmo ? <Button link compact variant="secondary" icon="open-outline" label="Pay with Venmo" onPress={() => onOpen(venmo)} /> : null}
      {cashapp ? <Button link compact variant="secondary" icon="open-outline" label="Pay with Cash App" onPress={() => onOpen(cashapp)} /> : null}
    </Stack>
  );
}
