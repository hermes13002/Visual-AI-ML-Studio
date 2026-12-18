import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { DigitsNeuralLabPage } from "./pages/DigitsNeuralLabPage";
import { ExperimentDetailPage } from "./pages/ExperimentDetailPage";
import { ExperimentGalleryPage } from "./pages/ExperimentGalleryPage";
import { ExperimentWorkspacePage } from "./pages/ExperimentWorkspacePage";
import { LiveInferenceStudioPage } from "./pages/LiveInferenceStudioPage";
import { useStudioStore } from "./store/useStudioStore";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  const theme = useStudioStore((s) => s.theme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ErrorBoundary>
          <Routes>
            <Route path="/" element={<ExperimentGalleryPage />} />
            <Route path="/labs/digits" element={<DigitsNeuralLabPage />} />
            <Route path="/experiments/:experimentId" element={<ExperimentDetailPage />} />
            <Route path="/workspace/:sessionId" element={<ExperimentWorkspacePage />} />
            <Route path="/workspace/:sessionId/inference" element={<LiveInferenceStudioPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ErrorBoundary>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
