export const environment = {
  production: true,
  apiUrl: 'https://xxxxxxxxxx.execute-api.region.amazonaws.com/prod',
  cognito: {
    userPoolId: 'us-east-1_XXXXXXXXX',
    clientId: 'XXXXXXXXXXXXXXXXXXXXXXXXXX',
    domain: 'xxxxxxxxxx.auth.us-east-1.amazoncognito.com',
    redirectSignIn: [window.location.origin],
    redirectSignOut: [window.location.origin],
  },
};
