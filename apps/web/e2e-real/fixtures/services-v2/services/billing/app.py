import os

from kafka import KafkaProducer

INVOICES = "invoice-raised"

producer = KafkaProducer(bootstrap_servers=os.environ["KAFKA_BOOTSTRAP_SERVERS"])


def raise_invoice(order):
    producer.send(INVOICES, value=order)
