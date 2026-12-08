import { Navigate, useNavigate } from 'react-router';
import { loadSession } from '../../api/session.ts';
import { t } from '../../i18n/t.ts';
import { GroupedList, SectionHeader } from '../../ui/GroupedList.tsx';
import { IconBulb, IconCamera, IconLayers, IconSun, IconTable } from '../../ui/icons.tsx';
import { IconTile } from '../../ui/IconTile.tsx';
import { Row } from '../../ui/Row.tsx';
import { StepLayout } from '../StepLayout.tsx';
import { firstScanStep, pathOf } from '../steps.ts';

/** "Before you scan": light and table tips so the camera step succeeds first time. */
export function Prepare() {
  const navigate = useNavigate();
  const docType = loadSession()?.docType ?? null;
  const first = firstScanStep(docType);
  if (!first) return <Navigate to={pathOf('docType')} replace />;

  return (
    <StepLayout
      step="prepare" icon={<IconCamera />} title={t('prepare.title')}
      primary={{ label: t('prepare.openCamera'), icon: <IconCamera />, onClick: () => navigate(pathOf(first)) }}
    >
      <GroupedList>
        <Row icon={<IconTile color="yellow"><IconSun /></IconTile>} title={t('prepare.bright')} detail={t('prepare.brightHint')} />
        <Row icon={<IconTile color="orange"><IconBulb /></IconTile>} title={t('prepare.lamp')} detail={t('prepare.lampHint')} />
        <Row icon={<IconTile color="gray"><IconLayers /></IconTile>} title={t('prepare.cover')} detail={t('prepare.coverHint')} />
        <Row icon={<IconTile color="gray"><IconTable /></IconTile>} title={t('prepare.table')} detail={t('prepare.tableHint')} />
      </GroupedList>
      {docType === 'ID_CARD' && (
        <>
          <SectionHeader>{t('prepare.bothSides')}</SectionHeader>
          <GroupedList>
            <div className="photos">
              <div className="cardthumb"><span>{t('prepare.front')}</span></div>
              <div className="cardthumb"><span>{t('prepare.back')}</span></div>
            </div>
          </GroupedList>
        </>
      )}
    </StepLayout>
  );
}
