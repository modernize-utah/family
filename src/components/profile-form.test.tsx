/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ProfileForm } from "./profile-form";

const mockUpdate = jest.fn();

jest.mock("../hooks/use-me", () => ({
  useProfile: () => ({
    isLoading: false,
    isError: false,
    data: {
      id: "profile_ada",
      userId: "user_ada",
      givenName: "Ada",
      middleName: "",
      familyName: "Lovelace",
      preferredName: "Ada",
      displayName: "Ada Lovelace",
      bio: "",
      birthDate: null,
      sex: null,
      phone: "",
      altEmail: "",
      image: "https://example.public.blob.vercel-storage.com/avatars/user_ada/photo.jpg",
      onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
    },
  }),
  useMe: () => ({
    isLoading: false,
    data: { person: { slug: "ada-lovelace", userId: "user_ada" } },
  }),
  useUpdateProfile: () => ({ mutateAsync: mockUpdate, isPending: false, isError: false, isSuccess: false }),
  useUploadAvatar: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDeleteAvatar: () => ({ mutateAsync: jest.fn(), isPending: false, isError: false }),
}));

jest.mock("./gender-select", () => ({
  GenderSelect: () => <select aria-label="Gender" />,
}));

jest.mock("./addresses-panel", () => ({
  AddressesPanel: () => <div>Addresses</div>,
}));

describe("profile details avatar", () => {
  it("shows an Avatar item with the current photo", () => {
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <ProfileForm />
      </QueryClientProvider>,
    );

    expect(screen.getByText("Avatar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change photo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
  });

  it("saves the family title", () => {
    render(<ProfileForm />);

    fireEvent.change(screen.getByLabelText("Family title"), { target: { value: "Mom" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));

    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ familyTitle: "Mom" }));
  });

  it("saves an optional suffix and maiden name", () => {
    render(<ProfileForm />);

    const suffix = screen.getByLabelText("Suffix");
    const maidenName = screen.getByLabelText("Maiden name");
    expect(suffix).not.toBeRequired();
    expect(maidenName).not.toBeRequired();
    fireEvent.change(suffix, { target: { value: "Jr." } });
    fireEvent.change(maidenName, { target: { value: "Byron" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));

    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ suffix: "Jr.", maidenName: "Byron" }));
  });

  it("previews and saves the profile color", () => {
    const { container } = render(<ProfileForm />);
    const save = screen.getByRole("button", { name: "Save details" });

    fireEvent.click(screen.getByRole("button", { name: "Green" }));
    expect(container.querySelector('[data-slot="avatar"]')).toHaveStyle({ border: "4px solid #15803d" });
    fireEvent.click(save);
    expect(mockUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ profileColor: "#15803d" }));

    fireEvent.click(screen.getByRole("button", { name: "No color" }));
    fireEvent.click(save);
    expect(mockUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ profileColor: null }));
  });
});
