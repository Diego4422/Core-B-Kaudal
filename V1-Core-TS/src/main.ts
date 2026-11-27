import './styles/app.css';
import { createState } from './state';
import { StorageManager } from './storage/StorageManager';
import { initializeApp } from './ui/app';

initializeApp(document, createState(new StorageManager()));
