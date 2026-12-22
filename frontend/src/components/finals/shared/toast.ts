import toast from 'react-hot-toast';

export const finalsToast = (message: string) => toast(message, { duration: 2200 });
export const finalsToastError = (message: string) => toast.error(message, { duration: 2600 });
