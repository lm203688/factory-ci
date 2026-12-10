import React from 'react';
import { StatusBar } from 'expo-status-bar';
import manifest from './src/manifest.json';
import { AppShell } from './src/shell/AppShell';

export default function App() {
  return (
    <>
      <StatusBar style="${manifest.designSystem === 'ledger' ? 'dark' : 'light'}" />
      <AppShell manifest={manifest} />
    </>
  );
}
