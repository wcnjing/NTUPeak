import { Navigate, Route, Routes } from 'react-router';
import { ApiProvider } from './apply/ApiContext.tsx';
import { ApplyRoutes } from './apply/ApplyRoutes.tsx';
import { ConsoleProvider } from './console/ConsoleContext.tsx';
import { ConsoleRoutes } from './console/ConsoleRoutes.tsx';
import { t } from './i18n/t.ts';

export function App() {
  return (
    <Routes>
      <Route path="/apply/*" element={<ApiProvider><ApplyRoutes /></ApiProvider>} />
      <Route path="/console/*" element={<ConsoleProvider><ConsoleRoutes /></ConsoleProvider>} />
      {/* /demo: Plan C Task C6 */}
      <Route path="/demo" element={<main><p>{t('placeholder.demo')}</p></main>} />
      <Route path="/" element={<Navigate to="/apply" replace />} />
      <Route path="*" element={<main><p>{t('notFound.title')}</p></main>} />
    </Routes>
  );
}
