import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import RetailApp from './retail/RetailApp'
import './retail/retail.css'

createRoot(document.getElementById('root')!).render(<StrictMode><RetailApp /></StrictMode>)
