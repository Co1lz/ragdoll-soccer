import './styles.css';
import { RagdollSoccerApp } from './ui/app';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app root container');
}

new RagdollSoccerApp(root);
