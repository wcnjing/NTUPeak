import { Navigate, Route, Routes } from 'react-router';
import { ApiProvider } from './apply/ApiContext.tsx';
import { ApplyRoutes } from './apply/ApplyRoutes.tsx';
import { ConsoleProvider } from './console/ConsoleContext.tsx';
import { ConsoleRoutes } from './console/ConsoleRoutes.tsx';
import { DemoPanel } from './demo/DemoPanel.tsx';
import { useEffect } from 'react';
import { useLang } from './i18n/lang.ts';
import { t } from './i18n/t.ts';

export function App() {
  // Re-renders the whole app when the language changes (t() reads it), and tells the browser the page language.
  const [lang] = useLang();
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return (
    <Routes>
      <Route path="/apply/*" element={<ApiProvider><ApplyRoutes /></ApiProvider>} />
      <Route path="/console/*" element={<ConsoleProvider><ConsoleRoutes /></ConsoleProvider>} />
      <Route path="/demo" element={<DemoPanel />} />
      <Route path="/" element={<Navigate to="/apply" replace />} />
      <Route path="*" element={<main><p>{t('notFound.title')}</p></main>} />
    </Routes>
  );
}
