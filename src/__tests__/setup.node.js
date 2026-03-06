// Jest setup for the "node" project.
// Defines globals that Expo/Metro inject at runtime but are absent in the plain
// Node test environment.
global.__DEV__ = true;
