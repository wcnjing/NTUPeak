import { Navigate, Route, Routes } from 'react-router';
import { ApplyPlaceholder } from './pages/ApplyPlaceholder.tsx';
import { t } from './i18n/t.ts';

export function App() {
  return (
    <Routes>
      <Route path="/apply/*" element={<ApplyPlaceholder />} />
      {/* Reserved for Plan C */}
      <Route path="/console/*" element={<main><p>{t('placeholder.console')}</p></main>} />
      <Route path="/demo" element={<main><p>{t('placeholder.demo')}</p></main>} />
      <Route path="/" element={<Navigate to="/apply" replace />} />
      <Route path="*" element={<main><p>{t('notFound.title')}</p></main>} />
    </Routes>
  );
}
