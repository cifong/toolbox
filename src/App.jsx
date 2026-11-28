import React from "react";
import {
  Routes,
  Route,
} from 'react-router-dom';
import 'assets/App.css';
import Header from "components/header";
import Login from 'pages/login/login';
import Dashboard from 'pages/dashboard/dashboard';
import HabitTrack from "pages/habittrack/habittrack";
import Ledger from "pages/ledger/ledger";
import Worksignin from "pages/worksignin/worksignin";
import WorkoutTimerIndex from "pages/workouttimer/index";
import WorkoutTimer from "pages/workouttimer/timer";
import Settings from "pages/settings/settings";
import Player from "pages/player/player";
import { AuthProvider, ProtectedRoute } from "components/authContextProvider";
import Navigation from "components/navigation";
function App() {
  return (
    <AuthProvider>
      <div className="app-shell">
        <Navigation />
        <Header />
        <main className="main-content">
          <Routes>
            <Route index element={<Login />} />
            <Route path="login" element={<Login />} />
            <Route element={<ProtectedRoute />}>
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="habittrack" element={<HabitTrack />} />
              <Route path="ledger" element={<Ledger />} />
              <Route path="worksignin" element={<Worksignin />} />
              <Route path="workouttimer" element={<WorkoutTimerIndex />} />
              <Route path="workouttimer/:tid" element={<WorkoutTimer />} />
              <Route path="settings" element={<Settings />} />
              <Route path="player" element={<Player />} />
            </Route>
            <Route path="*" element={<span>There's nothing here: 404!</span>} />
          </Routes>
        </main>
      </div>
    </AuthProvider>
  );
}

export default App;
