import { useState } from 'react';
import { t } from '../i18n/t.ts';
import { Button } from './Button.tsx';
import { IconCheck, IconHeadset } from './icons.tsx';
import { Sheet } from './Sheet.tsx';

/**
 * "Need help?" (green top-bar button on every screen; also offered on the time-out sheet after repeated failed scans): asks a staff member to call the customer, who can guide the scan
 * and check the ID with them. Demo only: "Call me now" shows the confirmation; no call is placed.
 */
export function HelpSheet({ onClose }: { onClose: () => void }) {
  const [requested, setRequested] = useState(false);
  return (
    <Sheet
      open onClose={onClose} icon={requested ? <IconCheck /> : <IconHeadset />} title={t('help.title')}
      actions={requested
        ? <Button onClick={onClose}>{t('common.close')}</Button>
        : <><Button variant="success" onClick={() => setRequested(true)} icon={<IconHeadset />}>{t('help.call')}</Button>
            <Button variant="plain" onClick={onClose}>{t('common.close')}</Button></>}
    >
      <p role={requested ? 'status' : undefined}>{t(requested ? 'help.calling' : 'help.body')}</p>
    </Sheet>
  );
}
