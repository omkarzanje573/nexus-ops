import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Landing from "./pages/Landing";
import Register from "./pages/Register";
import CreateOrg from "./pages/CreateOrg";
import Login from "./pages/Login";
import DashboardEntry from "./pages/DashboardEntry";
import OwnerDashboard from "./pages/OwnerDashboard";
import ManagerDashboard from "./pages/ManagerDashboard";
import TechnicianDashboard from "./pages/TechnicianDashboard";
import EmployeeDashboard from "./pages/EmployeeDashboard";
import AcceptInvitation from "./pages/AcceptInvitation";
import VerifyEmail from "./pages/VerifyEmail";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import PersonProgress from "./pages/PersonProgress";
import JoinWorkspace from "./pages/JoinWorkspace";
import TaskDetail from "./pages/TaskDetail";
import PeopleAccess from "./pages/PeopleAccess";
import EmployeeProfile from "./pages/EmployeeProfile";

const ProtectedRoute = ({ children }) => {
  const authenticated = localStorage.getItem("nexus_authenticated");
  if (!authenticated) {
    return <Navigate to="/login" replace />;
  }
  return children;
};

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* A & B: Public Website + Explore Product */}
        <Route path="/" element={<Landing />} />
        <Route path="/explore" element={<Landing />} />

        {/* C: Register Organization */}
        <Route path="/register" element={<Register />} />
        <Route path="/join" element={<JoinWorkspace />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        {/* E & F: Create Organization + Industry Selection */}
        <Route path="/create-org" element={<CreateOrg />} />

        {/* G, H & I: Organization Setup Wizard (Invite Team + Configure Modules) */}
        <Route path="/setup-wizard" element={<Navigate to="/dashboard" replace />} />

        {/* Returning Operator Sign In */}
        <Route path="/login" element={<Login />} />
        <Route path="/accept-invitation" element={<AcceptInvitation />} />

        {/* J & K: Operational Dashboard + Manage Operations */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardEntry />
            </ProtectedRoute>
          }
        />
        <Route path="/dashboard/owner" element={<ProtectedRoute><OwnerDashboard /></ProtectedRoute>} />
        <Route path="/dashboard/manager" element={<ProtectedRoute><ManagerDashboard /></ProtectedRoute>} />
        <Route path="/dashboard/technician" element={<ProtectedRoute><TechnicianDashboard /></ProtectedRoute>} />
        <Route path="/dashboard/employee" element={<ProtectedRoute><EmployeeDashboard /></ProtectedRoute>} />
        <Route path="/dashboard/people/:userId" element={<ProtectedRoute><PersonProgress /></ProtectedRoute>} />
        <Route path="/tasks/:taskId" element={<ProtectedRoute><TaskDetail /></ProtectedRoute>} />

        {/* People, invitations, employee records, and onboarding */}
        <Route path="/owner/people" element={<ProtectedRoute><PeopleAccess /></ProtectedRoute>} />
        <Route path="/owner/people/create" element={<ProtectedRoute><PeopleAccess /></ProtectedRoute>} />
        <Route path="/owner/people/:employeeId" element={<ProtectedRoute><EmployeeProfile /></ProtectedRoute>} />
        <Route path="/owner/invitations" element={<ProtectedRoute><PeopleAccess view="invitations" /></ProtectedRoute>} />
        <Route path="/owner/invitations/create" element={<ProtectedRoute><PeopleAccess view="invitations" /></ProtectedRoute>} />
        <Route path="/owner/invitations/bulk" element={<ProtectedRoute><PeopleAccess view="invitations" /></ProtectedRoute>} />
        <Route path="/owner/onboarding" element={<ProtectedRoute><PeopleAccess view="onboarding" /></ProtectedRoute>} />
        <Route path="/owner/onboarding/:onboardingId" element={<ProtectedRoute><PeopleAccess view="onboarding" /></ProtectedRoute>} />
        <Route path="/owner/team-structure" element={<ProtectedRoute><PeopleAccess view="structure" /></ProtectedRoute>} />
        <Route path="/owner/workforce" element={<ProtectedRoute><PeopleAccess /></ProtectedRoute>} />
        <Route path="/manager/team" element={<ProtectedRoute><PeopleAccess /></ProtectedRoute>} />
        <Route path="/manager/team/:employeeId" element={<ProtectedRoute><EmployeeProfile /></ProtectedRoute>} />
        <Route path="/manager/employees" element={<ProtectedRoute><PeopleAccess /></ProtectedRoute>} />
        <Route path="/manager/employees/create" element={<ProtectedRoute><PeopleAccess /></ProtectedRoute>} />
        <Route path="/manager/employees/:employeeId" element={<ProtectedRoute><EmployeeProfile /></ProtectedRoute>} />
        <Route path="/manager/invitations" element={<ProtectedRoute><PeopleAccess view="invitations" /></ProtectedRoute>} />
        <Route path="/manager/invitations/create" element={<ProtectedRoute><PeopleAccess view="invitations" /></ProtectedRoute>} />
        <Route path="/manager/invitations/bulk" element={<ProtectedRoute><PeopleAccess view="invitations" /></ProtectedRoute>} />
        <Route path="/manager/onboarding" element={<ProtectedRoute><PeopleAccess view="onboarding" /></ProtectedRoute>} />
        <Route path="/manager/onboarding/:onboardingId" element={<ProtectedRoute><PeopleAccess view="onboarding" /></ProtectedRoute>} />
        <Route path="/manager/team-structure" element={<ProtectedRoute><PeopleAccess view="structure" /></ProtectedRoute>} />
        <Route path="/manager/workload" element={<ProtectedRoute><PeopleAccess /></ProtectedRoute>} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
