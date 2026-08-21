import * as cdk from 'aws-cdk-lib';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { FrontendStack } from '../lib/frontend-stack';

describe('FrontendStack', () => {
  const createTemplate = () => {
    const app = new cdk.App();
    const stack = new FrontendStack(app, 'TestFrontendStack');

    return Template.fromStack(stack);
  };

  const getOnlyDistribution = (template: Template) => {
    const distributions = Object.entries(template.findResources('AWS::CloudFront::Distribution'));
    expect(distributions).toHaveLength(1);
    return distributions[0];
  };

  it('creates a private, encrypted, retained bucket', () => {
    const template = createTemplate();

    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
      BucketEncryption: {
        ServerSideEncryptionConfiguration: [
          {
            ServerSideEncryptionByDefault: {
              SSEAlgorithm: 'AES256',
            },
          },
        ],
      },
      OwnershipControls: {
        Rules: [{ ObjectOwnership: 'BucketOwnerEnforced' }],
      },
      BucketName: Match.absent(),
      WebsiteConfiguration: Match.absent(),
    });

    template.hasResource('AWS::S3::Bucket', {
      DeletionPolicy: 'Retain',
      UpdateReplacePolicy: 'Retain',
    });
  });

  it('enforces HTTPS for the bucket', () => {
    const template = createTemplate();

    template.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Deny',
            Principal: { AWS: '*' },
            Action: 's3:*',
            Condition: {
              Bool: {
                'aws:SecureTransport': 'false',
              },
            },
          }),
        ]),
      },
    });
  });

  it('creates exactly one SigV4 OAC for S3', () => {
    const template = createTemplate();

    template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);
    template.hasResourceProperties('AWS::CloudFront::OriginAccessControl', {
      OriginAccessControlConfig: {
        OriginAccessControlOriginType: 's3',
        SigningProtocol: 'sigv4',
        SigningBehavior: 'always',
      },
    });
  });

  it('does not synthesize deployment, OAI, certificate, DNS, or custom-domain resources', () => {
    const template = createTemplate();

    template.resourceCountIs('AWS::S3::Deployment', 0);
    template.resourceCountIs('Custom::S3BucketDeployment', 0);
    template.resourceCountIs('Custom::CDKBucketDeployment', 0);
    template.resourceCountIs('AWS::CloudFront::CloudFrontOriginAccessIdentity', 0);
    template.resourceCountIs('AWS::CertificateManager::Certificate', 0);

    const resources = template.toJSON().Resources as Record<string, { Type: string }>;
    expect(
      Object.values(resources).filter(({ Type }) => Type.startsWith('AWS::Route53::')),
    ).toHaveLength(0);

    const [, distributionResource] = getOnlyDistribution(template);
    const distribution = distributionResource as {
      Properties: {
        DistributionConfig: {
          Aliases?: unknown;
          ViewerCertificate?: unknown;
        };
      };
    };
    expect(distribution.Properties.DistributionConfig.Aliases).toBeUndefined();
    expect(distribution.Properties.DistributionConfig.ViewerCertificate).toBeUndefined();
  });

  it('does not add a public read allow to the bucket policy', () => {
    const template = createTemplate();
    const policies = template.findResources('AWS::S3::BucketPolicy');

    expect(Object.values(policies)).toSatisfy((resources) =>
      Object.values(
        resources as Record<
          string,
          { Properties?: { PolicyDocument?: { Statement?: unknown[] } } }
        >,
      ).every(
        (resource) =>
          !resource.Properties?.PolicyDocument?.Statement?.some(
            (statement) =>
              typeof statement === 'object' &&
              statement !== null &&
              'Effect' in statement &&
              statement.Effect === 'Allow' &&
              'Principal' in statement &&
              JSON.stringify(statement.Principal) === JSON.stringify('*') &&
              'Action' in statement &&
              (statement.Action === 's3:GetObject' ||
                (Array.isArray(statement.Action) && statement.Action.includes('s3:GetObject'))),
          ),
      ),
    );
  });

  it('creates the SPA CloudFront distribution with explicit cache behaviors', () => {
    const template = createTemplate();
    const [, distributionResource] = getOnlyDistribution(template);
    const distribution = distributionResource as {
      Properties: {
        DistributionConfig: {
          Aliases?: unknown;
          ViewerCertificate?: unknown;
          DefaultRootObject: string;
          DefaultCacheBehavior: Record<string, unknown>;
          CacheBehaviors?: Array<Record<string, unknown>>;
          CustomErrorResponses: Array<Record<string, unknown>>;
          Origins: Array<Record<string, unknown>>;
        };
      };
    };
    const config = distribution.Properties.DistributionConfig;

    expect(config.Aliases).toBeUndefined();
    expect(config.ViewerCertificate).toBeUndefined();
    expect(config.DefaultRootObject).toBe('index.html');
    expect(config.CustomErrorResponses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ErrorCode: 403,
          ResponseCode: 200,
          ResponsePagePath: '/index.html',
          ErrorCachingMinTTL: 0,
        }),
        expect.objectContaining({
          ErrorCode: 404,
          ResponseCode: 200,
          ResponsePagePath: '/index.html',
          ErrorCachingMinTTL: 0,
        }),
      ]),
    );

    expect(config.Origins).toHaveLength(1);
    const origin = config.Origins[0];
    expect(origin.DomainName).toEqual({
      'Fn::GetAtt': [expect.any(String), 'RegionalDomainName'],
    });
    expect(origin.OriginAccessControlId).toEqual(expect.anything());

    const behaviors = [
      { pathPattern: 'default', behavior: config.DefaultCacheBehavior },
      ...(config.CacheBehaviors ?? []).map((behavior) => ({
        pathPattern: behavior.PathPattern,
        behavior,
      })),
    ];
    const [responseHeadersPolicyId, ...additionalResponseHeadersPolicyIds] = behaviors.map(
      ({ behavior }) => behavior.ResponseHeadersPolicyId,
    );
    for (const additionalResponseHeadersPolicyId of additionalResponseHeadersPolicyIds) {
      expect(additionalResponseHeadersPolicyId).toEqual(responseHeadersPolicyId);
    }

    const expectedCachePolicies = new Map([
      ['default', cloudfront.CachePolicy.CACHING_DISABLED.cachePolicyId],
      ['*.js', cloudfront.CachePolicy.CACHING_OPTIMIZED.cachePolicyId],
      ['*.css', cloudfront.CachePolicy.CACHING_OPTIMIZED.cachePolicyId],
      ['assets/*', cloudfront.CachePolicy.CACHING_OPTIMIZED.cachePolicyId],
    ]);
    const pathPatterns = behaviors.map(({ pathPattern }) => pathPattern);
    expect(pathPatterns).toHaveLength(expectedCachePolicies.size);
    expect(pathPatterns).toEqual(['default', 'assets/*', '*.js', '*.css']);
    for (const { pathPattern, behavior } of behaviors) {
      expect(behavior.ViewerProtocolPolicy).toBe('redirect-to-https');
      expect(behavior.CachePolicyId).toBeDefined();
      expect(behavior.CachePolicyId).toBe(expectedCachePolicies.get(pathPattern as string));
    }
  });

  it('defines one exact security headers policy and applies it to every behavior', () => {
    const template = createTemplate();
    const policies = template.findResources('AWS::CloudFront::ResponseHeadersPolicy');
    expect(Object.keys(policies)).toHaveLength(1);

    const policy = Object.values(policies)[0] as {
      Properties: { ResponseHeadersPolicyConfig: Record<string, unknown> };
    };
    expect(policy.Properties.ResponseHeadersPolicyConfig).toEqual({
      Name: expect.any(String),
      SecurityHeadersConfig: {
        StrictTransportSecurity: {
          AccessControlMaxAgeSec: 31_536_000,
          IncludeSubdomains: true,
          Override: true,
        },
        ContentTypeOptions: { Override: true },
        FrameOptions: { FrameOption: 'DENY', Override: true },
        ReferrerPolicy: {
          ReferrerPolicy: 'strict-origin-when-cross-origin',
          Override: true,
        },
      },
    });

    const [, distributionResource] = getOnlyDistribution(template);
    const distribution = distributionResource as {
      Properties: {
        DistributionConfig: {
          DefaultCacheBehavior: { ResponseHeadersPolicyId: unknown };
          CacheBehaviors?: Array<{ ResponseHeadersPolicyId: unknown }>;
        };
      };
    };
    const behaviorPolicyIds = [
      distribution.Properties.DistributionConfig.DefaultCacheBehavior.ResponseHeadersPolicyId,
      ...(distribution.Properties.DistributionConfig.CacheBehaviors ?? []).map(
        ({ ResponseHeadersPolicyId }) => ResponseHeadersPolicyId,
      ),
    ];
    const securityHeadersLogicalId = Object.keys(policies)[0];
    const [defaultPolicyId, ...additionalPolicyIds] = behaviorPolicyIds;
    expect(defaultPolicyId).toEqual({ Ref: securityHeadersLogicalId });
    for (const policyId of additionalPolicyIds) {
      expect(policyId).toEqual(defaultPolicyId);
    }
  });

  it('scopes the generated OAC bucket policy to this distribution', () => {
    const template = createTemplate();
    const policies = template.findResources('AWS::S3::BucketPolicy');
    expect(Object.keys(policies)).toHaveLength(1);

    const policy = Object.values(policies)[0] as {
      Properties: {
        PolicyDocument: {
          Statement: Array<{
            Effect: string;
            Principal: unknown;
            Action: string | string[];
            Resource: unknown;
            Condition?: Record<string, unknown>;
          }>;
        };
      };
    };
    const statements = policy.Properties.PolicyDocument.Statement;
    const allowStatements = statements.filter(({ Effect }) => Effect === 'Allow');
    expect(allowStatements).toHaveLength(1);

    const bucketLogicalId = Object.keys(template.findResources('AWS::S3::Bucket'))[0];
    const [distributionLogicalId] = getOnlyDistribution(template);
    const [allowStatement] = allowStatements;
    expect(allowStatement.Principal).toEqual({ Service: 'cloudfront.amazonaws.com' });
    expect(allowStatement.Action).toBe('s3:GetObject');
    expect(allowStatement.Resource).toEqual({
      'Fn::Join': ['', [{ 'Fn::GetAtt': [bucketLogicalId, 'Arn'] }, '/*']],
    });
    expect(allowStatement.Condition).toEqual({
      StringEquals: {
        'AWS:SourceArn': {
          'Fn::Join': [
            '',
            [
              'arn:',
              { Ref: 'AWS::Partition' },
              ':cloudfront::',
              { Ref: 'AWS::AccountId' },
              ':distribution/',
              { Ref: distributionLogicalId },
            ],
          ],
        },
      },
    });

    expect(statements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          Effect: 'Deny',
          Principal: { AWS: '*' },
          Action: 's3:*',
          Condition: { Bool: { 'aws:SecureTransport': 'false' } },
        }),
      ]),
    );
  });

  it('defines only the four public infrastructure outputs', () => {
    const template = createTemplate();
    const outputs = template.toJSON().Outputs as Record<string, unknown>;
    expect(Object.keys(outputs)).toEqual([
      'BucketName',
      'DistributionId',
      'CloudFrontUrl',
      'Region',
    ]);
    const bucketLogicalId = Object.keys(template.findResources('AWS::S3::Bucket'))[0];
    const [distributionLogicalId] = getOnlyDistribution(template);
    expect(outputs).toMatchObject({
      BucketName: { Value: { Ref: bucketLogicalId } },
      DistributionId: { Value: { Ref: distributionLogicalId } },
      CloudFrontUrl: {
        Value: {
          'Fn::Join': ['', ['https://', { 'Fn::GetAtt': [distributionLogicalId, 'DomainName'] }]],
        },
      },
      Region: { Value: { Ref: 'AWS::Region' } },
    });
  });
});
