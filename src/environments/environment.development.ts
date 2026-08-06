export const environment = {
  production: false,
  apiUrl: 'https://gtea5va9ug.execute-api.us-east-1.amazonaws.com/dev',
  cognito: {
    region: 'us-east-1',
    userPoolId: 'us-east-1_YOo16iM1d',
    clientId: '69t1dsmce545c2ode6f0l7bklh',
    domain: 'oak-recipe-dev.auth.us-east-1.amazoncognito.com',
    redirectSignIn: ['http://localhost:4200'],
    redirectSignOut: ['http://localhost:4200'],
  },
};
