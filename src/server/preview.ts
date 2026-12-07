/** Only the intended Ireland production branch may use the deployed connectors. */
export function inAmplifyProduction(): boolean {
  const arn = process.env.AMPLIFY_BACKEND_BRANCH_ARN;
  if (!arn && !process.env.AMPLIFY_DATABASE_HOST && !process.env.VALKEY_HOST && !process.env.AMPLIFY_BACKEND_URL) return false;
  if (arn !== "arn:aws:amplifygen3:eu-west-1:240782756416:app/investment-pool-platform/environment/production/branch/production") {
    throw new Error("Expected the Ireland production branch");
  }
  return true;
}
