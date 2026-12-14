data "aws_iam_policy_document" "bad" {
  statement {
    # ruleid: iam-wildcard-action
    actions   = ["s3:*"]
    resources = ["arn:aws:s3:::documents/*"]
  }
  statement {
    # ruleid: iam-wildcard-action
    actions   = ["s3:Get*"]
    resources = ["arn:aws:s3:::documents/*"]
  }
}

resource "aws_iam_policy" "inline" {
  policy = jsonencode({
    Statement = [{
      # ruleid: iam-wildcard-action
      Action   = "*"
      Resource = "*"
    }]
  })
}

data "aws_iam_policy_document" "good" {
  statement {
    # ok: iam-wildcard-action
    actions   = ["s3:GetObject", "s3:PutObject"]
    resources = ["arn:aws:s3:::documents/*"]
  }
}
