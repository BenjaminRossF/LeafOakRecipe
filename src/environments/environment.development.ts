export const environment = {
  production: false,
  apiUrl: 'https://ube95u6qe6.execute-api.us-east-1.amazonaws.com/dev',
  cognito: {
    userPoolId: 'us-east-1_SXelFiaZM',
    clientId: '1p9kstkipn81attaf61dti366k',
    domain: 'https://oakrecipe.auth.us-east-1.amazoncognito.com',
    redirectSignIn: ['http://localhost:4200'],
    redirectSignOut: ['http://localhost:4200'],
  },
};
