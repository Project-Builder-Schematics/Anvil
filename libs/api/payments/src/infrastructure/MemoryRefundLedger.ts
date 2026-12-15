import { Injectable } from '@nestjs/common';
import type { RefundLedger } from '../domain/driven-ports/RefundLedger';

@Injectable()
export class MemoryRefundLedger implements RefundLedger {}
