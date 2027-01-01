// First import on purpose: the reply listener must exist before anything draws, because iOS may start the app in the
// background, with no screen, just to hand over an answer.
import './src/inbox.ts';
import { registerRootComponent } from 'expo';
import App from './src/App.tsx';

registerRootComponent(App);
