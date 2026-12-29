import { installFormBackdropGuard } from './lib/formBackdropGuard';
import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import NutritionApp from './NutritionApp';
import { RatingCentralNotices } from './components/RatingCentralNotices';
installFormBackdropGuard();
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><NutritionApp/><RatingCentralNotices nutritionOnly/></React.StrictMode>);
