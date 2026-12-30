import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createHashRouter, RouterProvider } from 'react-router';
import { Empty } from './components/common';
import { Layout } from './components/layout';
import { AnalysisPage } from './pages/analysis';
import { Dashboard } from './pages/dashboard';
import { HandPage } from './pages/hand-detail';
import { Hands } from './pages/hands';
import { Imports } from './pages/imports';
import { SessionPage } from './pages/session-detail';
import { Sessions } from './pages/sessions';
import { Settings } from './pages/settings';
import { TournamentPage, Tournaments } from './pages/tournaments';
import './styles/index.css';

const router = createHashRouter([
  {
    element: <Layout />,
    errorElement: <Empty title="Something went wrong">Restart PokerVision. Your data is not affected.</Empty>,
    children: [
      { path: '/', element: <Dashboard /> },
      { path: '/sessions', element: <Sessions /> },
      { path: '/sessions/:id', element: <SessionPage /> },
      { path: '/hands', element: <Hands /> },
      { path: '/hands/:id', element: <HandPage /> },
      { path: '/tournaments', element: <Tournaments /> },
      { path: '/tournaments/:id', element: <TournamentPage /> },
      { path: '/analysis', element: <AnalysisPage /> },
      { path: '/imports', element: <Imports /> },
      { path: '/settings', element: <Settings /> },
    ],
  },
]);
// Nothing goes over a network, so there is nothing to retry or refocus for.
const client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, networkMode: 'always' }, mutations: { networkMode: 'always' } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
