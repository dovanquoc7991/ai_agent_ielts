import { useState } from 'react'
import { RouterProvider } from 'react-router'
import { createAppRouter } from './router'

function App() {
  // Created once per mount; the router owns history and scroll restoration.
  const [router] = useState(createAppRouter)
  return <RouterProvider router={router} />
}

export default App
