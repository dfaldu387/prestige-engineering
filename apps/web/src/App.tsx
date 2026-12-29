import { BrowserRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { queryClient } from './lib/query-client';
import { AuthProvider } from './contexts/auth-context';
import { ThemeProvider } from './contexts/theme-context';
import { SidebarProvider } from './contexts/sidebar-context';
import { DevelopmentBar } from './components/layout/development-bar';
import { TooltipProvider } from './components/ui/tooltip';
import { AppRoutes } from './routes';

export default function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <DevelopmentBar />
          <BrowserRouter>
            <AuthProvider>
              <SidebarProvider>
                <AppRoutes />
                <Toaster position="top-right" richColors closeButton />
              </SidebarProvider>
            </AuthProvider>
          </BrowserRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
