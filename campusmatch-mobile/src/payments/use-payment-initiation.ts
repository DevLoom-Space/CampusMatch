import { useMutation } from "@tanstack/react-query";
import { api } from "@/src/api/client";

export type PlanCode = "3d" | "7d" | "30d";

export type InitiatePaymentResponse = {
  message?: string;
  checkout_request_id?: string | null;
  merchant_request_id?: string | null;
  checkout_link?: string | null;
  phone_number?: string | null;
};

export type InitiatePaymentPayload = {
  planCode: PlanCode;
  phoneNumber: string;
};

/**
 * Hook to initiate an M-Pesa STK push for premium checkout
 */
export function usePaymentInitiation() {
  const mutation = useMutation({
    mutationFn: async ({ planCode, phoneNumber }: InitiatePaymentPayload): Promise<InitiatePaymentResponse> => {
      const response = await api.post<InitiatePaymentResponse>(
        "/payments/mpesa/stk/initiate/",
        {
          plan_code: planCode,
          phone_number: phoneNumber,
        }
      );
      return response.data;
    },
    throwOnError: false,
  });

  return {
    initiate: mutation.mutate,
    initiateAsync: mutation.mutateAsync,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    error: mutation.error,
    data: mutation.data,
    reset: mutation.reset,
  };
}
