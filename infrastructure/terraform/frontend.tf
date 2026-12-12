module "frontend" {
  source         = "git::https://github.com/chris-arsenault/ahara-tf-patterns.git//modules/website"
  prefix         = local.prefix
  hostname       = local.frontend_hostname
  site_directory = "${path.module}/../../frontend/dist"

  runtime_config = {
    apiBaseUrl       = "https://${local.api_hostname}"
    accessApiBaseUrl = local.access_api_url
    opsApiBaseUrl    = "https://ops.services.${local.domain_name}"
    appBaseUrl       = "https://${local.frontend_hostname}"
    productName      = local.product_name
    authIssuer       = module.ctx.cognito_issuer
    authDomain       = module.ctx.cognito_domain
    cognitoClientId  = module.cognito_app.client_id
  }
}
