export const environment = {
  production: false,
  apiUrl: 'http://localhost:3000',
  // Cognito config omitted for local dev — mock auth middleware handles auth.
  // Uncomment and fill in when testing against real Cognito:
  // cognito: {
  //   userPoolId: '...',
  //   clientId: '...',
  //   domain: '...',
  //   redirectSignIn: ['http://localhost:4200'],
  //   redirectSignOut: ['http://localhost:4200'],
  // },
};
