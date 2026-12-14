import logging

logger = logging.getLogger(__name__)


def handle(row, doc):
    # ruleid: pii-in-log-python
    logger.info("parsed row for %s", row.pan)
    # ruleid: pii-in-log-python
    logging.warning(f"masking failed for {doc.aadhaar_number}")
    # ok: pii-in-log-python
    logger.info("parsed row %s", row.id)
    # ruleid: money-float-python
    amount = float(row.amount)
    return amount
