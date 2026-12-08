import { ThemeProvider } from 'next-themes';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { lazy, Suspense } from 'react';
import { Route, Switch, Router as WouterRouter } from 'wouter';
import { LoadingScreen } from '@/components/shared/loading-screen';
import { ScrollToTop } from '@/components/shared/scroll-to-top';
import { AuthProvider } from '@/hooks/use-auth';
import { BrandTheme } from '@/components/shared/brand-theme';


// Pages
import Home from '@/pages/home';
import Login from '@/pages/auth/login';
const ChangePassword = lazy(() => import('@/pages/auth/change-password'));
const ParentDashboard = lazy(() => import('@/pages/parent/dashboard'));
const PrivacyPolicy = lazy(() => import('@/pages/privacy-policy'));
const ParentChildren = lazy(() => import('@/pages/parent/children'));
const ParentGrades = lazy(() => import('@/pages/parent/grades'));
const ParentFees = lazy(() => import('@/pages/parent/fees'));
const ParentAnnouncements = lazy(() => import('@/pages/parent/announcements'));
const ParentNewsletters = lazy(() => import('@/pages/parent/newsletters'));
const ParentPaymentSubmissions = lazy(() => import('@/pages/parent/payment-submissions'));
const ParentPaymentHistory = lazy(() => import('@/pages/parent/payment-history'));
import NotFound from '@/pages/not-found';

// Admin
const AdminDashboard = lazy(() => import('@/pages/admin/dashboard'));
const AdminStudents = lazy(() => import('@/pages/admin/students'));
const AdminTeachers = lazy(() => import('@/pages/admin/teachers'));
const AdminParents = lazy(() => import('@/pages/admin/parents'));
const AdminClasses = lazy(() => import('@/pages/admin/classes'));
const AdminSubjects = lazy(() => import('@/pages/admin/subjects'));
const AdminStudentEnrollments = lazy(() => import('@/pages/admin/student-enrollments'));
const AdminReportCards = lazy(() => import('@/pages/admin/report-cards'));
const AdminReportRemarks = lazy(() => import('@/pages/admin/report-remarks'));
const TeacherReportRemarks = lazy(() => import('@/pages/teacher/report-remarks'));
const AdminClassSubjects = lazy(() => import('@/pages/admin/class-subjects'));
const AdminGrades = lazy(() => import('@/pages/admin/grades'));
const AdminReports = lazy(() => import('@/pages/admin/reports'));
const AdminSchoolFees = lazy(() => import('@/pages/admin/school-fees'));
const AdminAnnouncements = lazy(() => import('@/pages/admin/announcements'));
const AdminNewsletters = lazy(() => import('@/pages/admin/newsletters'));
const AdminSettings = lazy(() => import('@/pages/admin/settings'));
const AdminAuditLog = lazy(() => import('@/pages/admin/audit-log'));
const AdminStudentImport = lazy(() => import('@/pages/admin/student-import'));
const AdminPromotion = lazy(() => import('@/pages/admin/promotion'));

// Teacher
const TeacherDashboard = lazy(() => import('@/pages/teacher/dashboard'));
const TeacherClasses = lazy(() => import('@/pages/teacher/classes'));
const TeacherGrading = lazy(() => import('@/pages/teacher/grading'));
const TeacherStudents = lazy(() => import('@/pages/teacher/students'));
const TeacherAnnouncements = lazy(() => import('@/pages/teacher/announcements'));
const TeacherHomework = lazy(() => import('@/pages/teacher/homework'));
const TeacherNewsletters = lazy(() => import('@/pages/teacher/newsletters'));

// Accountant
const AccountantDashboard = lazy(() => import('@/pages/accountant/dashboard'));
const AccountantClasses = lazy(() => import('@/pages/accountant/classes'));
const AccountantPaymentReview = lazy(() => import('@/pages/accountant/payment-review'));
const FinancialReports = lazy(() => import('@/pages/accountant/financial-reports'));
const AccountantAnnouncements = lazy(() => import('@/pages/accountant/announcements'));
const AccountantNewsletters = lazy(() => import('@/pages/accountant/newsletters'));
const AccountantFeeConfigurationPage = lazy(() => import('@/pages/accountant/fee-configuration'));

// Student
const StudentDashboard = lazy(() => import('@/pages/student/dashboard'));
const StudentGrades = lazy(() => import('@/pages/student/grades'));
const StudentAnnouncements = lazy(() => import('@/pages/student/announcements'));
const StudentHomework = lazy(() => import('@/pages/student/homework'));
const StudentNewsletters = lazy(() => import('@/pages/student/newsletters'));


const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 0, // Always refetch on mount to ensure fresh data
    },
  },
});

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/login" component={Login} />
      <Route path="/privacy-policy" component={PrivacyPolicy} />
      <Route path="/change-password" component={ChangePassword} />

      {/* Admin Routes */}
      <Route path="/admin" component={AdminDashboard} />
      <Route path="/admin/students" component={AdminStudents} />
      <Route path="/admin/student-directory" component={AdminStudents} />
      <Route path="/admin/teachers" component={AdminTeachers} />
      <Route path="/admin/parents" component={AdminParents} />
      <Route path="/admin/classes" component={AdminClasses} />
      <Route path="/admin/subjects" component={AdminSubjects} />
      <Route path="/admin/student-enrollments" component={AdminStudentEnrollments} />
      <Route path="/admin/report-cards" component={AdminReportCards} />
      <Route path="/admin/report-remarks" component={AdminReportRemarks} />
      <Route path="/admin/audit-log" component={AdminAuditLog} />
      <Route path="/admin/student-import" component={AdminStudentImport} />
      <Route path="/admin/promotion" component={AdminPromotion} />
      <Route path="/teacher/report-remarks" component={TeacherReportRemarks} />
      <Route path="/admin/class-subjects" component={AdminClassSubjects} />
      <Route path="/admin/grade-management" component={AdminGrades} />
      <Route path="/admin/grades" component={AdminGrades} />
      <Route path="/admin/reports" component={AdminReports} />
      <Route path="/admin/school-fees" component={AdminSchoolFees} />
      <Route path="/admin/announcements" component={AdminAnnouncements} />
      <Route path="/admin/newsletters" component={AdminNewsletters} />
      <Route path="/admin/settings" component={AdminSettings} />

      {/* Teacher Routes */}
      <Route path="/teacher" component={TeacherDashboard} />
      <Route path="/teacher/classes" component={TeacherClasses} />
      <Route path="/teacher/grading" component={TeacherGrading} />
      <Route path="/teacher/students" component={TeacherStudents} />
      <Route path="/teacher/announcements" component={TeacherAnnouncements} />
      <Route path="/teacher/homework" component={TeacherHomework} />
      <Route path="/teacher/newsletters" component={TeacherNewsletters} />

      {/* Accountant Routes */}
      <Route path="/accountant" component={AccountantDashboard} />
      <Route path="/accountant/classes" component={AccountantClasses} />
      <Route path="/accountant/payment-review" component={AccountantPaymentReview} />
      <Route path="/accountant/financial-reports" component={FinancialReports} />
      <Route path="/accountant/announcements" component={AccountantAnnouncements} />
      <Route path="/accountant/newsletters" component={AccountantNewsletters} />
      <Route path="/accountant/fee-configuration" component={AccountantFeeConfigurationPage} />
      
      {/* Student Routes */}
      <Route path="/student" component={StudentDashboard} />
      <Route path="/student/grades" component={StudentGrades} />
      <Route path="/student/announcements" component={StudentAnnouncements} />
      <Route path="/student/homework" component={StudentHomework} />
      <Route path="/student/newsletters" component={StudentNewsletters} />

      {/* Parent Routes */}
      <Route path="/parent" component={ParentDashboard} />
      <Route path="/parent/children" component={ParentChildren} />
      <Route path="/parent/grades" component={ParentGrades} />
      <Route path="/parent/fees" component={ParentFees} />
      <Route path="/parent/payment-submissions" component={ParentPaymentSubmissions} />
      <Route path="/parent/payment-history" component={ParentPaymentHistory} />
      <Route path="/parent/announcements" component={ParentAnnouncements} />
      <Route path="/parent/newsletters" component={ParentNewsletters} />

      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AuthProvider>
            <BrandTheme />
            <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
              <ScrollToTop />
              <Suspense fallback={<LoadingScreen />}>
                <Router />
              </Suspense>
            </WouterRouter>
          </AuthProvider>
          <Toaster position="top-center" richColors />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
