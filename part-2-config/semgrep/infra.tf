data "aws_iam_policy_document" "bad" {
  statement {
    # ruleid: iam-wildcard-action
    actions   = ["s3:*"]
    resources = ["arn:aws:s3:::documents/*"]
  }
}

data "aws_iam_policy_document" "good" {
  statement {
    # ok: iam-wildcard-action
    actions   = ["s3:GetObject", "s3:PutObject"]
    resources = ["arn:aws:s3:::documents/*"]
  }
}
