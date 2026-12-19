import { Switch, Route, Router, useRoute, useLocation } from "wouter";
import { queryClient } from "./assets/lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/assets/hooks/use-auth";
import NotFound from "@/assets/pages/not-found";
import Login from "@/assets/pages/Login";
import Register from "@/assets/pages/register";
import Header from "@/assets/layout/header";
import Footer from "@/assets/layout/footer";
import PracticeDetailPage from "./assets/pages/PracticeDetailPage";
import AdminDashboard from "./assets/pages/AdminDashboard";
import CreateTest from "./assets/pages/create-test";
import TestList from "./assets/pages/test-list";
import { TooltipProvider } from "./assets/ui/tooltip";
import { Toaster } from "./assets/components/ui/toaster";
import Practice from "@/assets/pages/Practice";
import CreateListeningTest from "./assets/pages/create-listening-test";
import ChangePassword from "./assets/pages/ChangePassword";
import UserListPage from "./assets/pages/UserListPage";
import UserSidebar from "./assets/components/UserSidebar";
import CreateWritingTest from "./assets/pages/CreateWritingTest";
import CreateSpeakingTest from "./assets/pages/CreateSpeakingTest";
import { useEffect, useState } from "react";
import { cn } from "./assets/lib/utils";
import Home from "./assets/pages/Home";
import TestLayout from "./assets/components/TestLayout";
import SnowFall from "./assets/components/SnowFall";
import ForgotPassword from "./assets/pages/ForgotPassword";
import ResetPassword from "./assets/pages/ResetPassword";
import CreatePostPage from "./assets/pages/CreatePostPage";
import PostListPage from "./assets/pages/PostListPage";
import FeedbackListPage from "./assets/pages/FeedbackListPage";
import CreateFullTestPage from "./assets/pages/CreateFullTestPage";
import FullTestBackgroundImagesPage from "./assets/pages/FullTestBackgroundImagesPage";
import FullTestListAdminPage from "./assets/pages/FullTestListAdminPage";
import AiApiKeysPage from "./assets/pages/AiApiKeysPage";
import FlashcardPage from "./assets/pages/FlashcardPage";
import VocabularyLibraryPage from "./assets/pages/vocabulary/VocabularyLibraryPage";
import VocabularyDetailPage from "./assets/pages/vocabulary/VocabularyDetailPage";
import AdminVocabularyListPage from "./assets/pages/vocabulary/AdminVocabularyListPage";
import AdminVocabularyEditorPage from "./assets/pages/vocabulary/AdminVocabularyEditorPage";
import AudioManager from "./assets/pages/audio-manager";
import DemoAudioScript from "./assets/components/DemoAudioScript";
import AnalysisPage from "./assets/pages/AnalysisPage";
import ProgressPage from "./assets/pages/progress";
import SessionExpiredDialog from "./assets/components/SessionExpiredDialog";
import GoogleClassroomPage from "./assets/pages/GoogleClassroomPage";
import { useToast } from "./assets/hooks/use-toast";
import { me } from "./assets/hooks/use-user";
import type { ApiErrorDetail } from "./assets/lib/queryClient";
import { ThemeProvider } from "next-themes";

function ExamApp() {
  return (
    <main className="exam-theme-scope min-h-screen bg-neutral-bg">
      <Switch>
        <Route path="/practice/:skill/:part/:id">
          <TestLayout>
            <PracticeDetailPage />
          </TestLayout>
        </Route>
      </Switch>
    </main>
  );
}

function AuthenticatedApp({ isAdminEditMode, onAdminEditModeChange }: { isAdminEditMode: boolean; onAdminEditModeChange: (enabled: boolean) => void }) {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkScreenSize = () => {
      setIsMobile(window.innerWidth < 768);
    };

    checkScreenSize();
    window.addEventListener('resize', checkScreenSize);

    return () => window.removeEventListener('resize', checkScreenSize);
  }, []);

  const [location] = useLocation();
  const showSnow = location === "/" || location === "/home" || /^\/practice\/[^/]+\/?$/.test(location);

  return (
    <div className="app-theme-scope flex flex-col min-h-screen bg-neutral-bg">
      {showSnow && <SnowFall />}
      <Header isAdminEditMode={isAdminEditMode} onAdminEditModeChange={onAdminEditModeChange} />
      {!isMobile && (
        <UserSidebar
          onToggle={(collapsed) => setIsSidebarCollapsed(collapsed)}
          menuType="user"
          isAdminEditMode={isAdminEditMode}
        />
      )}
      <div className={cn(
        "flex-1 pt-[68px] overflow-y-auto transition-all duration-300 main-content",
        isMobile ? "ml-0" : isSidebarCollapsed ? "ml-20" : "ml-64"
      )}>
        <main className="px-1 py-4">
          <Switch>
            <Route path="/"><Home isAdminEditMode={isAdminEditMode} /></Route>
            <Route path="/home"><Home isAdminEditMode={isAdminEditMode} /></Route>
            <Route path="/practice/:section" component={Practice} /> {/* Giữ nguyên route này cho các phần practice khác */}
            <Route path="/flashcards" component={FlashcardPage} /> {/* Route mới cho FlashcardPage */}
            <Route path="/vocabulary" component={VocabularyLibraryPage} />
            <Route path="/vocabulary/:id" component={VocabularyDetailPage} />
            <Route path="/analysis" component={AnalysisPage} />
            <Route path="/progress" component={ProgressPage} />
            <Route path="/classroom" component={GoogleClassroomPage} />
            <Route path="/profile" component={DemoAudioScript} />
            <Route path="/register" component={Register} />
            <Route path="/change-password" component={ChangePassword} />
            <Route component={NotFound} />
          </Switch>
        </main>
      </div>
      <Footer />
    </div>
  );
}

function AdminApp() {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkScreenSize = () => {
      setIsMobile(window.innerWidth < 1024);
    };

    checkScreenSize();
    window.addEventListener('resize', checkScreenSize);

    return () => window.removeEventListener('resize', checkScreenSize);
  }, []);

  return (
    <div className="app-theme-scope flex flex-col min-h-screen bg-neutral-bg">
      <Header />
      {!isMobile && (
        <UserSidebar
          onToggle={(collapsed) => setIsSidebarCollapsed(collapsed)}
          menuType="admin"
        />
      )}
      <div className={cn(
        "flex-1 pt-[68px] overflow-y-auto transition-all duration-300 main-content",
        isMobile ? "ml-0" : isSidebarCollapsed ? "ml-20" : "ml-64"
      )}>
        <main className="px-4 py-5">
          <PublicAdminPage />
        </main>
      </div>
      <Footer />
    </div>
  );
}

function PublicApp() {
  return (
    <Switch>
      <Route path="/" component={Login} />
      <Route path="/login" component={Login} />
      <Route path="/home" component={Login} />
      <Route path="/forgot-password" component={ForgotPassword} />
      <Route path="/reset-password" component={ResetPassword} />
      <Route component={Login} />
    </Switch>
  );
}

function PublicAdminPage() {
  return (
    <Switch>
      <Route path="/admin" component={AdminDashboard} />
      <Route path="/admin/create-reading-test" component={CreateTest} />
      <Route path="/admin/create-listening-test" component={CreateListeningTest} />
      <Route path="/admin/tests" component={TestList} />
      <Route path="/admin/create-writing-test" component={CreateWritingTest} />
      <Route path="/admin/create-speaking-test" component={CreateSpeakingTest} />
      <Route path="/admin/create-reading-test/:id" component={CreateTest} />
      <Route path="/admin/create-listening-test/:id" component={CreateListeningTest} />
      <Route path="/admin/create-speaking-test/:id" component={CreateSpeakingTest} />
      <Route path="/admin/create-writing-test/:id" component={CreateWritingTest} />
      <Route path="/admin/users" component={UserListPage} />
      <Route path="/admin/create-full-test" component={CreateFullTestPage} />
      <Route path="/admin/create-full-test/:id" component={CreateFullTestPage} />
      <Route path="/admin/full-test-background-images" component={FullTestBackgroundImagesPage} />
      <Route path="/admin/full-test-list" component={FullTestListAdminPage} />
      <Route path="/admin/create-stories" component={CreatePostPage} />
      <Route path="/admin/create-stories/:id" component={CreatePostPage} />
      <Route path="/admin/posts" component={PostListPage} />
      <Route path="/admin/feedback" component={FeedbackListPage} />
      <Route path="/admin/ai-api-keys" component={AiApiKeysPage} />
      <Route path="/admin/vocabulary" component={AdminVocabularyListPage} />
      <Route path="/admin/vocabulary/new" component={AdminVocabularyEditorPage} />
      <Route path="/admin/vocabulary/:id/edit" component={AdminVocabularyEditorPage} />

    </Switch>
  );
}

function ApiErrorListener() {
  const { toast } = useToast();

  useEffect(() => {
    const handleApiError = (event: Event) => {
      const customEvent = event as CustomEvent<ApiErrorDetail>;
      const detail = customEvent.detail;

      if (!detail) return;
      if (detail.status === 401) return;

      toast({
        title: detail.status === 0 ? "Connection problem" : "Request failed",
        description:
          detail.status === 0
            ? detail.message
            : detail.message || "Something went wrong while loading data.",
        variant: "destructive",
        duration: 5000,
      });
    };

    window.addEventListener("api:error", handleApiError);
    return () => window.removeEventListener("api:error", handleApiError);
  }, [toast]);

  return null;
}

function AppContent() {
  const { isAuthenticated } = useAuth();
  const { data: user } = me();
  const [location, setLocation] = useLocation();
  const [isAdminEditMode, setIsAdminEditMode] = useState(false);

  const isAdminPage = location.startsWith("/admin");
  const isExamPage = /^\/practice\/[^/]+\/[^/]+\/[^/]+$/.test(location);
  const noLayoutRoutes = [
    "/change-password",
    "/register",
  ];
  const publicRoutes = new Set([
    "/",
    "/login",
    "/home",
    "/forgot-password",
    "/reset-password",
    "/register",
  ]);

  useEffect(() => {
    if (!isAuthenticated && !publicRoutes.has(location)) {
      setLocation("/login", { replace: true });
    }
  }, [isAuthenticated, location, setLocation]);

  useEffect(() => {
    if (!isAuthenticated || user?.role !== "admin") {
      setIsAdminEditMode(false);
    }
  }, [isAuthenticated, user?.role]);

  // Nếu là các trang không cần layout
  if (noLayoutRoutes.includes(location)) {
    return (
      <Switch>
        <Route path="/change-password" component={ChangePassword} />
        <Route path="/register" component={Register} />
      </Switch>
    );
  }

  if (!isAuthenticated) {
    return <PublicApp />;
  }
  if (isAdminPage) {
    return <AdminApp />;
  }

  return isExamPage
    ? <ExamApp />
    : <AuthenticatedApp isAdminEditMode={isAdminEditMode} onAdminEditModeChange={setIsAdminEditMode} />;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider
        attribute="class"
        value={{ light: "site-light", dark: "site-dark" }}
        defaultTheme="light"
        forcedTheme="light" // Theme switching is temporarily hidden: always light. Remove forcedTheme (and flip SHOW_THEME_TOGGLE in header.tsx) to re-enable.
        enableSystem={false}
        themes={["light", "dark"]}
        storageKey="app-theme-mode"
      >
        <AuthProvider>
          <TooltipProvider>
            <Toaster />
            <ApiErrorListener />
            <SessionExpiredDialog />
            <AppContent />
          </TooltipProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
