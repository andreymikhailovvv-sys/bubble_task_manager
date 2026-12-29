import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import NutritionApp from './NutritionApp';
import { RatingCentralNotices } from './components/RatingCentralNotices';
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><NutritionApp/><RatingCentralNotices nutritionOnly/></React.StrictMode>);
