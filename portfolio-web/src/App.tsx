import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import PortfolioPage from './PortfolioPage'

// Split out so visitors never download the admin panel or its stylesheet.
const AdminPage = lazy(() => import('./AdminPage'))
const ReviewPage = lazy(() => import('./ReviewPage'))

function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Suspense fallback={null}>
        <Routes>
          <Route element={<PortfolioPage />} path="/" />
          <Route element={<ReviewPage />} path="/review" />
          <Route element={<AdminPage />} path="/admin" />
          <Route element={<Navigate replace to="/" />} path="*" />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

export default App
