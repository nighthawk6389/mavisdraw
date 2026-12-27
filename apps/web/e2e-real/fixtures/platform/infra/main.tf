variable "environment" {
  default = "dev"
}

resource "aws_sqs_queue" "refunds" {
  name = "platform-${var.environment}-refunds"
}

resource "aws_lambda_function" "invoices" {
  function_name = "platform-${var.environment}-invoices"
  filename      = data.archive_file.invoices.output_path
  environment {
    variables = {
      TABLE = aws_dynamodb_table.invoices.name
    }
  }
}

data "archive_file" "invoices" {
  type       = "zip"
  source_dir = "${path.module}/../services/invoices"
}

resource "aws_lambda_event_source_mapping" "refunds" {
  event_source_arn = aws_sqs_queue.refunds.arn
  function_name    = aws_lambda_function.invoices.arn
}

resource "aws_dynamodb_table" "invoices" {
  name = "invoices"
}
