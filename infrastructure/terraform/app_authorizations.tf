# The owner's row in ahara-business-app-authorizations is data the Ahara
# account app (ahara-auth) edits. Terraform stops managing it and leaves it in
# place; the pool trigger gives the owner every registered app without it.
removed {
  from = aws_dynamodb_table_item.seed_chris_app_authorization

  lifecycle {
    destroy = false
  }
}
